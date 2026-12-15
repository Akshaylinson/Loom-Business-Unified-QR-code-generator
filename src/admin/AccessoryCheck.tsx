import { useEffect, useState } from 'react';
import type { TapTag } from '@shared/nfc';
import { nfcDestination } from '@shared/nfc';
import { adminApi } from '@/services/api';
import { fetchPublicBusinessProfile } from '@/services/profiles';

export function AccessoryCheck({
  businessId,
  qr,
  onReady,
}: {
  businessId: string;
  qr: string;
  onReady: (ready: boolean) => void;
}) {
  const [tags, setTags] = useState<TapTag[]>([]);
  const [selected, setSelected] = useState('');
  const [readQr, setReadQr] = useState('');
  const [readNfc, setReadNfc] = useState('');
  const [installed, setInstalled] = useState(false);
  const [failure, setFailure] = useState('');
  const [live, setLive] = useState(false);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    adminApi
      .listTags(businessId)
      .then((result) => {
        if (active)
          setTags(
            result.items.filter(
              (t) => t.verification !== 'none' && !['inactive', 'replaced'].includes(t.status),
            ),
          );
      })
      .catch(() => {
        if (active) setFailure('Inventory unavailable. QR-only printing is available.');
      });
    fetchPublicBusinessProfile(businessId, controller.signal, new URL(qr).origin)
      .then((result) => {
        if (active) setLive(result.kind === 'ok' && result.profile.status === 'active');
      })
      .catch(() => {});
    return () => {
      active = false;
      controller.abort();
    };
  }, [businessId, qr]);
  const tag = tags.find((t) => t.id === selected);
  const paired =
    !!tag &&
    live &&
    installed &&
    readQr === qr &&
    readNfc === tag.destination &&
    tag.destination === nfcDestination(new URL(qr).origin, businessId, tag.id);
  useEffect(() => {
    onReady(paired);
    return () => onReady(false);
  }, [paired, onReady]);
  const input = 'mt-1 block w-full rounded-lg border border-slate-300 p-2';
  return (
    <div className="rounded-2xl border bg-white p-5 space-y-3 no-print">
      <h2 className="font-semibold">Combined QR + NFC accessory</h2>
      <p className="text-sm">
        Select an installed, verified tag to prepare a TAP OR SCAN label. The QR export always encodes the QR
        destination.
      </p>
      <label className="block text-sm">
        Installed tag
        <select
          className={input}
          value={selected}
          onChange={(e) => {
            setSelected(e.target.value);
            setInstalled(false);
            setReadQr('');
            setReadNfc('');
          }}
        >
          <option value="">QR only</option>
          {tags.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label} · {t.id}
            </option>
          ))}
        </select>
      </label>
      {failure && <p role="alert">{failure}</p>}
      {tag && (
        <div className="space-y-3 text-sm">
          <label className="block">
            URL read from the scanned QR proof
            <input value={readQr} onChange={(e) => setReadQr(e.target.value.trim())} className={input} />
          </label>
          <label className="block">
            URL read from the installed NFC tag
            <input value={readNfc} onChange={(e) => setReadNfc(e.target.value.trim())} className={input} />
          </label>
          <label className="block">
            <input type="checkbox" checked={installed} onChange={(e) => setInstalled(e.target.checked)} /> I
            tested both on this accessory and both opened this business.
          </label>
          <p role="status">
            {paired
              ? 'Pair verified. The print layout includes the combined label.'
              : 'QR-only label until both read-back URLs match the live business.'}
          </p>
        </div>
      )}
    </div>
  );
}
