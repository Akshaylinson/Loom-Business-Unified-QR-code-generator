import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { adminApi } from '@/services/api';
import { useAdmin } from './AdminContext';
import type { AdminBusinessRecord, BusinessListSummary } from '@shared/types';
import {
  canApply,
  CHIPS,
  CHIP_BYTES,
  ndefBytes,
  nfcDestination,
  PRODUCTS,
  type TagAction,
  type TapTag,
} from '@shared/nfc';
import { nfcMessage, readerClass, readUri, verifyUri, writeUri } from '@/utils/webNfc';
import { useIdentityImage } from '@/utils/useIdentityImage';
import { fetchPublicBusinessProfile } from '@/services/profiles';

const panel = 'rounded-2xl border border-slate-200 bg-white p-5 space-y-4';
const field = 'block mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm';
const button =
  'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium disabled:opacity-40';
const primary = 'rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40';

async function copyUrl(value: string) {
  if (!navigator.clipboard) throw new Error('Clipboard unavailable');
  await navigator.clipboard.writeText(value);
}

export function NfcStudio() {
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<BusinessListSummary[]>([]);
  const [id, setId] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => {
      adminApi
        .listBusinesses({ q: query, pageSize: 100 })
        .then((result) => {
          if (alive) {
            setItems(result.items);
            setId((prev) =>
              result.items.some((b) => b.business_id === prev) ? prev : (result.items[0]?.business_id ?? ''),
            );
            setError('');
          }
        })
        .catch(() => {
          if (alive) setError('Business search failed. Search again to retry.');
        });
    }, 150);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query]);
  return (
    <div className="space-y-5">
      <header>
        <p className="text-sm text-violet-700">Loom Tap</p>
        <h1 className="text-2xl font-bold">NFC Studio</h1>
        <p>Tap or Scan. Every Connection.</p>
      </header>
      <section className={panel}>
        <label className="block">
          Search businesses
          <input className={field} value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <label className="block">
          Business
          <select className={field} value={id} onChange={(e) => setId(e.target.value)}>
            {items.map((b) => (
              <option key={b.business_id} value={b.business_id}>
                {b.business_name}
              </option>
            ))}
          </select>
        </label>
        {error && <p role="alert">{error}</p>}
      </section>
      {id && <TagInventory key={id} id={id} />}
    </div>
  );
}

function TagInventory({ id }: { id: string }) {
  const { notify } = useAdmin();
  const [record, setRecord] = useState<AdminBusinessRecord>();
  const [origin, setOrigin] = useState('');
  const [live, setLive] = useState(false);
  const [tags, setTags] = useState<TapTag[]>([]);
  const [selected, setSelected] = useState('');
  const [label, setLabel] = useState('');
  const [chip, setChip] = useState<TapTag['chip']>('NTAG213');
  const [product, setProduct] = useState<TapTag['product']>('NFC sticker');
  const [capacity, setCapacity] = useState(144);
  const [placement, setPlacement] = useState('');
  const [notes, setNotes] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [failure, setFailure] = useState('');
  const [cost, setCost] = useState('');
  const registrationKey = useRef('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let alive = true;
    setLive(false);
    const controller = new AbortController();
    Promise.all([adminApi.getBusiness(id), adminApi.getSettings(), adminApi.listTags(id)])
      .then(([r, s, t]) => {
        if (!alive) return;
        nfcDestination(s.public_origin, id);
        setRecord(r);
        setOrigin(s.public_origin);
        setTags(t.items);
        setFailure('');
        setSelected((prev) => (t.items.some((tag) => tag.id === prev) ? prev : (t.items[0]?.id ?? '')));
        if (r.published?.status === 'active') {
          void fetchPublicBusinessProfile(id, controller.signal, s.public_origin)
            .then((result) => {
              if (alive) setLive(result.kind === 'ok' && result.profile.status === 'active');
            })
            .catch(() => {});
        }
      })
      .catch((e) => {
        if (alive) setFailure(nfcMessage(e));
      });
    return () => {
      alive = false;
      controller.abort();
    };
  }, [id, attempt]);
  const profile = record?.draft ?? record?.published;
  const logo = useIdentityImage(profile && 'logo_url' in profile ? profile.logo_url : null, id, true);
  const tag = tags.find((t) => t.id === selected);
  async function register(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      registrationKey.current ||= crypto.randomUUID();
      const created = await adminApi.registerTag(id, {
        requestId: registrationKey.current,
        unit_cost_inr: cost === '' ? null : Number(cost),
        label,
        product,
        chip,
        placement,
        notes,
        capacity: chip === 'Other NDEF' ? capacity : CHIP_BYTES[chip],
      });
      setTags((prev) => [created, ...prev]);
      setSelected(created.id);
      setLabel('');
      registrationKey.current = '';
    } catch (error) {
      notify('error', nfcMessage(error));
    } finally {
      setSaving(false);
    }
  }
  if (failure)
    return (
      <div role="alert">
        {failure}{' '}
        <button className={button} onClick={() => setAttempt((a) => a + 1)}>
          Reload inventory
        </button>
      </div>
    );
  if (!record || !origin) return <p>Loading inventory…</p>;
  return (
    <>
      <section className={panel}>
        <div className="flex items-center gap-3">
          {logo.src && <img className="size-14 rounded-full object-contain" {...logo} alt="Business logo" />}
          <div>
            <h2 className="font-semibold">{profile?.business_name}</h2>
            <p className="break-all text-xs font-mono">{id}</p>
          </div>
        </div>
        <p className="text-sm">Published status · {record.published?.status ?? 'Unpublished draft'}</p>
        <p className={live ? 'text-emerald-800' : 'text-amber-800'}>
          {live
            ? 'Published profile verified on the public site'
            : 'Live destination unconfirmed. Prepare a tag, then verify the published profile before distribution.'}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <code className="break-all text-sm">{nfcDestination(origin, id)}</code>
          <button
            className={button}
            onClick={() =>
              copyUrl(nfcDestination(origin, id)).then(
                () => notify('success', 'Business NFC URL copied.'),
                () => notify('info', 'Select and copy the displayed URL.'),
              )
            }
          >
            Copy business NFC URL
          </button>
        </div>
      </section>
      <form className={panel} onSubmit={register}>
        <h2 className="font-semibold">Register a physical tag</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            Label
            <input
              required
              maxLength={100}
              className={field}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </label>
          <label>
            Product
            <select
              className={field}
              value={product}
              onChange={(e) => setProduct(e.target.value as TapTag['product'])}
            >
              {PRODUCTS.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <label>
            Chip
            <select
              className={field}
              value={chip}
              onChange={(e) => setChip(e.target.value as TapTag['chip'])}
            >
              {CHIPS.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          {chip === 'Other NDEF' && (
            <label>
              Writable capacity (bytes)
              <input
                className={field}
                type="number"
                required
                min={1}
                max={65535}
                value={capacity}
                onChange={(e) => setCapacity(e.target.valueAsNumber)}
              />
            </label>
          )}
          <label>
            Placement
            <input
              list="placements"
              maxLength={100}
              className={field}
              value={placement}
              onChange={(e) => setPlacement(e.target.value)}
            />
          </label>
          <datalist id="placements">
            {[
              'Billing counter',
              'Shop entrance',
              'Reception',
              'Table number',
              'Waiting area',
              'Product display',
              'Checkout',
            ].map((p) => (
              <option key={p}>{p}</option>
            ))}
          </datalist>
          <label>
            Acquisition cost per tag (₹, optional)
            <input
              type="number"
              min="0"
              max="1000000"
              step="0.01"
              className={field}
              value={cost}
              onChange={(e) => setCost(e.target.value)}
            />
          </label>
          <label>
            Private notes
            <input
              maxLength={500}
              className={field}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>
        </div>
        <button className={primary} disabled={saving}>
          Register tag
        </button>
      </form>
      <section className={panel}>
        <h2 className="font-semibold">Inventory · {tags.length} registered</h2>
        <p className="text-sm">
          {tags.filter((t) => !t.programmed_at).length} unprogrammed · {tags.filter((t) => t.programmed_at).length} programmed ·{' '}
          {tags.filter((t) => t.verification !== 'none').length} verified ·{' '}
          {tags.filter((t) => t.locked).length} permanently locked
        </p>
        <p className="text-sm">
          {PRODUCTS.map((p) => ({ p, n: tags.filter((t) => t.product === p).length }))
            .filter((v) => v.n)
            .map((v) => v.p + ' × ' + v.n)
            .join(' · ')}
        </p>
        <p className="text-sm">
          {['created', 'written', 'verified', 'locked', 'distributed', 'inactive', 'replaced']
            .map((s) => s + ' ' + tags.filter((t) => t.status === s).length)
            .join(' · ')}
        </p>
        {tags.length > 0 && (
          <label>
            Physical tag
            <select className={field} value={selected} onChange={(e) => setSelected(e.target.value)}>
              {tags.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label} · {t.id} · {t.status}
                </option>
              ))}
            </select>
          </label>
        )}
      </section>
      {tag && (
        <TagProgrammer
          key={tag.id}
          tag={tag}
          live={live}
          origin={origin}
          onUpdate={(changed) => setTags((prev) => prev.map((t) => (t.id === changed.id ? changed : t)))}
          reload={() => setAttempt((a) => a + 1)}
        />
      )}
      <Link className="text-sm underline" to={'/admin/qr/' + id}>
        Prepare a QR + NFC accessory in QR Studio
      </Link>
    </>
  );
}

function TagProgrammer({
  tag,
  live,
  origin,
  onUpdate,
  reload,
}: {
  tag: TapTag;
  live: boolean;
  origin: string;
  onUpdate: (tag: TapTag) => void;
  reload: () => void;
}) {
  const [message, setMessage] = useState('');
  const [inspected, setInspected] = useState(false);
  const [manual, setManual] = useState('');
  const [busy, setBusy] = useState(false);
  const operation = useRef<AbortController | null>(null);
  useEffect(() => () => operation.current?.abort(), []);
  const Reader = readerClass();
  const bytes = ndefBytes(tag.destination);
  const fits = bytes <= tag.capacity && tag.destination === nfcDestination(origin, tag.business_id, tag.id);
  async function run(action: TagAction | 'inspect' | 'overwrite') {
    if (operation.current) return;
    const controller = new AbortController();
    const signal = controller.signal;
    const timed = setTimeout(() => controller.abort(new DOMException('Timed out', 'TimeoutError')), 45000);
    const hardware = ['inspect', 'write', 'overwrite', 'verify', 'lock'].includes(action);
    operation.current = controller;
    setBusy(true);
    try {
      if (hardware && !Reader) throw new Error('Use the manual programming instructions on this device.');
      if (!fits && (hardware || action === 'manual'))
        throw new Error('Check the destination and chip capacity.');
      if (
        action === 'overwrite' &&
        (!inspected ||
          !window.confirm(
            'Overwrite all existing records on the inspected tag? Keep only that tag near the phone.',
          ))
      )
        return;
      if (
        action === 'lock' &&
        !window.confirm(
          'Permanently lock this tag? This is irreversible. Keep only the verified tag near the phone.',
        )
      )
        return;
      if (
        !live &&
        ['write', 'overwrite', 'manual'].includes(action) &&
        !window.confirm('The public profile is unconfirmed. Continue preparing this tag?')
      )
        return;
      let observed: string | undefined;
      const reader = hardware && Reader ? new Reader() : null;
      if (reader) setMessage('Hold one tag near the phone and keep it still.');
      if (action === 'inspect') {
        if (!reader) return;
        const existing = await readUri(reader, signal);
        setInspected(true);
        setMessage(existing ? 'Existing URI: ' + existing : 'Blank tag or other NDEF content found.');
        return;
      }
      if ((action === 'write' || action === 'overwrite') && reader) {
        await writeUri(reader, tag.destination, action === 'overwrite', signal);
        setInspected(false);
        setMessage('Physical write succeeded. Saving inventory…');
      }
      if (action === 'verify' && reader) observed = await verifyUri(reader, tag.destination, signal);
      if (action === 'lock' && reader) {
        if (!reader.makeReadOnly) throw new Error('This browser cannot lock tags.');
        await verifyUri(reader, tag.destination, signal);
        await reader.makeReadOnly({ signal });
        observed = tag.destination;
        setMessage('Physical lock succeeded. Saving inventory…');
      }
      if (action === 'manual') {
        if (manual !== tag.destination)
          throw new Error('Paste the exact URI read back from the external app.');
        observed = manual;
      }
      const updated = await adminApi.changeTag(tag, action === 'overwrite' ? 'write' : action, observed);
      onUpdate(updated);
      setMessage('Inventory saved · ' + updated.status + ' · verification ' + updated.verification);
      if (action === 'lock' && reader) {
        setMessage('Locked. Hold the tag near the phone for a final URI check.');
        await verifyUri(reader, tag.destination, signal);
        setMessage('Locked tag URI read back successfully.');
      }
    } catch (error) {
      setMessage(
        (previous) =>
          (previous.includes('succeeded') ? previous.split('. ')[0] + '. ' : '') + nfcMessage(error),
      );
    } finally {
      clearTimeout(timed);
      operation.current = null;
      setBusy(false);
    }
  }
  const actionButton = (action: TagAction, label: string, extra = true) => (
    <button
      className={button}
      disabled={busy || !extra || !canApply(tag, action)}
      onClick={() => void run(action)}
    >
      {label}
    </button>
  );
  return (
    <section className={panel}>
      <h2 className="font-semibold">Program {tag.label}</h2>
      <p className="text-sm">
        {tag.product} · {tag.chip} · {tag.placement || 'No placement'} · {tag.status} · {tag.verification}
      </p>
      <p className="text-xs">
        Registered {tag.created_at} · Last programmed {tag.programmed_at ?? 'Never'}
        {tag.unit_cost_inr != null && ' · ₹' + tag.unit_cost_inr + ' per unit'}
      </p>
      {tag.notes && <p>{tag.notes}</p>}
      <code className="block break-all rounded-lg bg-slate-50 p-3">{tag.destination}</code>
      <button
        className={button}
        onClick={() =>
          copyUrl(tag.destination).then(
            () => setMessage('URL copied.'),
            () => setMessage('Select and copy the displayed URL.'),
          )
        }
      >
        Copy NFC URL
      </button>
      <p className={fits ? 'text-sm' : 'text-red-700'}>
        {bytes} bytes estimated including overhead · {tag.capacity} bytes selected.{' '}
        {fits ? 'Fits the selected chip.' : 'Use a larger chip or check the registered origin.'}
      </p>
      <p className="text-xs">
        NTAG213 is recommended for short links. NTAG215 and NTAG216 provide more space.
      </p>
      <p className="text-sm">
        {Reader
          ? 'Web NFC is available. NFC hardware and permission are checked when you use it.'
          : 'Browser writing unavailable. Use an NFC-enabled phone with an external writer.'}
      </p>
      {Reader && (
        <div className="flex flex-wrap gap-2">
          <button className={button} disabled={busy} onClick={() => void run('inspect')}>
            Inspect tag
          </button>
          {actionButton('write', 'Write blank NFC tag', fits)}
          {inspected && (
            <button
              className={button}
              disabled={busy || !fits || !canApply(tag, 'write')}
              onClick={() => void run('overwrite')}
            >
              Overwrite inspected tag
            </button>
          )}
          {actionButton('verify', 'Verify by read-back', fits)}
          {typeof Reader.prototype.makeReadOnly === 'function' &&
            actionButton('lock', 'Permanently lock tag', fits)}
          {busy && (
            <button className={button} onClick={() => operation.current?.abort()}>
              Cancel NFC operation
            </button>
          )}
        </div>
      )}
      <details>
        <summary>Manual programming with NFC Tools</summary>
        <p className="my-3 text-sm">
          In NFC Tools choose Write → Add a record → URL / URI. Paste the NFC URL, select Write, and hold the
          phone against the tag. In Read, scan it again, open the business profile and paste the URI you
          actually read below.
        </p>
        <label>
          Read-back URI
          <input className={field} value={manual} onChange={(e) => setManual(e.target.value)} />
        </label>
        {actionButton('manual', 'Record manual verification', fits && manual === tag.destination)}
      </details>
      <div className="flex flex-wrap gap-2">
        {actionButton('distribute', 'Mark distributed', live)}
        {actionButton('deactivate', 'Mark inactive')}
        {actionButton('replace', 'Mark replaced')}
        <button className={button} disabled={busy} onClick={reload}>
          Refresh inventory
        </button>
      </div>
      <p className="text-xs text-slate-600">
        Inactive and replaced tags still open their stored URL. Use tamper-resistant mounting and keep a
        printed QR fallback. Ordinary tags can be copied and provide no identity or payment authentication.
      </p>
      <p role="status" className="break-words text-sm font-medium">
        {message}
      </p>
    </section>
  );
}
