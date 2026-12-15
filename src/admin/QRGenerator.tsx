import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { DEFAULT_PUBLIC_ORIGIN } from '@shared/constants';
import type { BusinessListSummary } from '@shared/types';
import { buildCanonicalProfileUrl, isProductionOrigin } from '@shared/utils';
import { AccessoryCheck } from './AccessoryCheck';
import { QRPreview } from '@/components/QRPreview';
import { adminApi } from '@/services/api';

export function AdminQRGeneratorPage() {
  const { id } = useParams<{ id?: string }>();
  const [businesses, setBusinesses] = useState<BusinessListSummary[]>([]);
  const [pairedBusiness,setPairedBusiness] = useState('');
  const [selectedId, setSelectedId] = useState<string>(id ?? '');

  useEffect(() => {
    adminApi.listBusinesses({ pageSize: 100 }).then((res) => {
      setBusinesses(res.items);
      if (!id && res.items[0]) {
        setSelectedId(res.items[0].business_id);
      }
    });
  }, [id]);

  useEffect(() => {
    if (id) setSelectedId(id);
  }, [id]);

  const selected = businesses.find((b) => b.business_id === selectedId) ?? null;
  const configuredOrigin =
    (import.meta.env.VITE_PUBLIC_ORIGIN as string | undefined) ||
    DEFAULT_PUBLIC_ORIGIN;
  const onAccessoryReady = useCallback((ready:boolean)=>setPairedBusiness(ready ? selectedId : ''),[selectedId]);
  const qrPayload = selected ? buildCanonicalProfileUrl(configuredOrigin, selected.business_id, 'qr') : '';
  const canonicalDisplayUrl = selected ? buildCanonicalProfileUrl(configuredOrigin, selected.business_id) : '';
  const nonProd = !isProductionOrigin(configuredOrigin);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Business QR Studio</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Generates permanent production QR codes (<code className="font-mono text-xs">?src=qr</code>) with print-ready counter sheets.
          </p>
        </div>

        <div className="min-w-[260px]">
          <label htmlFor="admin-qr-select" className="sr-only">Select business</label>
          <select
            id="admin-qr-select"
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900"
          >
            {businesses.map((b) => (
              <option key={b.business_id} value={b.business_id}>
                {b.business_name} ({b.has_pending_draft && !b.last_published_at ? 'Unpublished' : b.status})
              </option>
            ))}
          </select>
        </div>
      </div>

      {selected ? (
        <>
        <AccessoryCheck key={selectedId} businessId={selectedId} qr={qrPayload} onReady={onAccessoryReady}/>
        <QRPreview
          combinedAccessory={pairedBusiness===selectedId}
          payload={qrPayload}
          businessName={selected.business_name}
          businessId={selected.business_id}
          paymentEnabled={selected.payment_enabled && selected.payment_verified}
          canonicalDisplayUrl={canonicalDisplayUrl}
          isUnpublishedDraft={!selected.last_published_at}
          isNonProductionOrigin={nonProd}
        />
        </>
      ) : (
        <div className="border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
          Select or create a business first to generate its permanent QR code.
        </div>
      )}
    </div>
  );
}
