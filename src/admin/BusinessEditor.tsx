import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Plus,
  QrCode,
  Save,
  ShieldCheck,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  DEFAULT_PUBLIC_ORIGIN,
  FONT_ALLOWLIST,
  LIMITS,
  LINK_TYPES,
  LINK_TYPE_META,
  SCHEMA_VERSION,
  THEME_PRESETS,
  type AllowedFont,
  type LinkType,
} from '@shared/constants';
import { BusinessProfileSchema } from '@shared/schemas';
import type { AdminBusinessRecord, BusinessProfile, LinkItem, PrivateBusinessMetadata } from '@shared/types';
import { buildCanonicalProfileUrl, getContrastRatio, meetsWcagAA, parseUpiUri } from '@shared/utils';
import { BusinessHero } from '@/components/BusinessHero';
import { BusinessProfileRenderer } from '@/components/BusinessProfileRenderer';
import { adminApi, ApiClientError } from '@/services/api';
import { decodeQrFromImageSource } from '@/utils/qr';
import { useAdmin } from './AdminContext';

type EditorTab = 'identity' | 'contact' | 'links' | 'theme' | 'payment' | 'notes' | 'preview';

const TABS: Array<{ id: EditorTab; label: string }> = [
  { id: 'identity', label: 'Identity' },
  { id: 'contact', label: 'Contact' },
  { id: 'links', label: 'Links' },
  { id: 'theme', label: 'Theme' },
  { id: 'payment', label: 'Payment' },
  { id: 'notes', label: 'Internal Notes' },
  { id: 'preview', label: 'Preview' },
];

async function reencodeImage(
  file: File,
  maxDim: number,
  format: 'image/webp' | 'image/png',
  cropHeight?: number,
): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Could not decode image file'));
      i.src = url;
    });

    const canvas = document.createElement('canvas');
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    canvas.width = cropHeight ? maxDim : Math.max(1, Math.round(img.width * scale));
    canvas.height = cropHeight ?? Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    if (cropHeight) {
      const ratio = maxDim / cropHeight;
      const width = Math.min(img.width, img.height * ratio);
      const height = width / ratio;
      ctx.drawImage(img, (img.width - width) / 2, (img.height - height) / 2, width, height,
        0, 0, canvas.width, canvas.height);
      for (const quality of [0.86, 0.72, 0.55]) {
        const dataUrl = canvas.toDataURL(format, quality);
        const encodedLength = dataUrl.length - dataUrl.indexOf(',') - 1;
        const maxEncodedLength = Math.floor(LIMITS.MAX_COVER_OUTPUT_BYTES / 3) * 4;
        if (encodedLength <= maxEncodedLength) {
          return dataUrl;
        }
      }
      throw new Error('This cover is too large after compression. Try a simpler image or a JPEG.');
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL(format, 0.9);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function AdminBusinessEditorPage() {
  const { id } = useParams<{ id: string }>();
  return <BusinessEditor key={id} id={id} />;
}

function BusinessEditor({ id }: { id?: string }) {
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const { notify, requestReauth } = useAdmin();

  // New creation state
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [newTagline, setNewTagline] = useState('');
  const [newOwnerName, setNewOwnerName] = useState('');
  const [newOwnerContact, setNewOwnerContact] = useState('');
  const [creating, setCreating] = useState(false);

  // Existing editor state
  const [record, setRecord] = useState<AdminBusinessRecord | null>(null);
  const [draft, setDraft] = useState<BusinessProfile | null>(null);
  const [meta, setMeta] = useState<PrivateBusinessMetadata | null>(null);
  const [activeTab, setActiveTab] = useState<EditorTab>('identity');
  const [dirty, setDirty] = useState(false);
  const [uploadingImage, setUploadingImage] = useState<'logo' | 'cover' | null>(null);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [verificationNote, setVerificationNote] = useState('');
  const [decodedQrPreview, setDecodedQrPreview] = useState<string | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const loadRecord = async (targetId: string) => {
    setLoadError(null);
    try {
      const rec = await adminApi.getBusiness(targetId);
      setRecord(rec);
      const baseProfile: BusinessProfile =
        rec.draft ??
        (rec.published && 'theme' in rec.published
          ? rec.published
          : {
              schema_version: SCHEMA_VERSION,
              business_id: rec.business_id,
              status: rec.published?.status ?? 'active',
              business_name:
                (rec.published && 'business_name' in rec.published ? rec.published.business_name : undefined) ??
                rec.business_id,
              category: null,
              tagline: null,
              description: null,
              logo_url: null,
              contact: { phone: null, email: null, whatsapp: null, address: null, location_url: null, opening_hours: null },
              theme: { background_color: '#FFFFFF', font_color: '#0F172A', font_family: 'Plus Jakarta Sans' },
              links: [],
              payment: { enabled: false, upi_id: null, payee_name: null, qr_image_url: null, payment_url: null },
              created_at: rec.published?.created_at ?? new Date().toISOString(),
              updated_at: rec.published?.updated_at ?? new Date().toISOString(),
            });
      setDraft(structuredClone(baseProfile));
      setMeta(structuredClone(rec.metadata));
      setVerificationNote(rec.metadata.verification_record || '');
      setDirty(false);
      setValidationErrors(rec.validation_errors);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load business');
    }
  };

  useEffect(() => {
    if (!isNew && id) {
      void loadRecord(id);
    }
  }, [id, isNew]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const created = await adminApi.createBusiness({
        business_name: newName.trim(),
        category: newCategory.trim() || null,
        tagline: newTagline.trim() || null,
        owner_name: newOwnerName.trim() || null,
        owner_contact: newOwnerContact.trim() || null,
      });
      notify('success', `Allocated permanent UUID ${created.business_id}.`);
      navigate(`/admin/businesses/${created.business_id}`, { replace: true });
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Creation failed');
    } finally {
      setCreating(false);
    }
  };

  const contrastRatio = useMemo(() => {
    if (!draft) return 21;
    return getContrastRatio(draft.theme.font_color, draft.theme.background_color);
  }, [draft]);

  const contrastOk = useMemo(() => {
    if (!draft) return true;
    return meetsWcagAA(draft.theme.font_color, draft.theme.background_color);
  }, [draft]);

  const updateDraft = (updater: (prev: BusinessProfile) => BusinessProfile) => {
    setDraft((prev) => (prev ? updater(prev) : prev));
    setDirty(true);
  };

  const updateMeta = (patch: Partial<PrivateBusinessMetadata>) => {
    setMeta((prev) => (prev ? { ...prev, ...patch } : prev));
    setDirty(true);
  };

  const handleSaveDraft = async (): Promise<AdminBusinessRecord | null> => {
    if (!draft || !meta || !record || uploadingImage) return null;
    const parsed = BusinessProfileSchema.safeParse(draft);
    if (!parsed.success) {
      const errs = parsed.error.issues.map((i) => `${i.path.join('.') || 'profile'}: ${i.message}`);
      setValidationErrors(errs);
      notify('error', `Fix ${errs.length} validation issue(s) before saving.`);
      return null;
    }
    setValidationErrors([]);
    setSaving(true);
    try {
      const saved = await adminApi.saveDraft(draft.business_id, {
        profile: parsed.data,
        metadata: {
          owner_name: meta.owner_name,
          owner_contact: meta.owner_contact,
          internal_notes: meta.internal_notes,
          qr_delivered: meta.qr_delivered,
          analytics_enabled: meta.analytics_enabled,
          qr_content_hash: meta.qr_content_hash,
        },
        expected_revision: record.metadata.draft_revision,
      });
      setRecord(saved);
      setDraft(structuredClone(saved.draft ?? parsed.data));
      setMeta(structuredClone(saved.metadata));
      setDirty(false);
      setValidationErrors(saved.validation_errors);
      notify('success', `Draft saved (revision ${saved.metadata.draft_revision}). Public site unchanged.`);
      return saved;
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        notify('error', 'Draft revision conflict detected. Reloading latest draft...');
        await loadRecord(draft.business_id);
      } else if (err instanceof ApiClientError && err.fieldErrors) {
        const list = Object.entries(err.fieldErrors).flatMap(([k, v]) => v.map((m) => `${k}: ${m}`));
        setValidationErrors(list);
        notify('error', err.message);
      } else {
        notify('error', err instanceof Error ? err.message : 'Save failed');
      }
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !draft) return;
    if (file.type === 'image/svg+xml' || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      notify('error', 'Only PNG, JPEG, or WebP logos are allowed (SVG rejected).');
      return;
    }
    if (file.size > LIMITS.MAX_LOGO_INPUT_BYTES) {
      notify('error', 'Source logo exceeds 2 MB limit.');
      return;
    }
    setUploadingImage('logo');
    try {
      const dataUrl = await reencodeImage(file, LIMITS.MAX_LOGO_DIMENSION, 'image/webp');
      const res = await adminApi.uploadAsset(draft.business_id, 'logo', dataUrl, '');
      updateDraft((p) => ({ ...p, logo_url: res.asset_url }));
      notify('success', 'Logo re-encoded, stripped, and staged.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Logo upload failed');
    } finally {
      setUploadingImage(null);
    }
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !draft) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > LIMITS.MAX_COVER_INPUT_BYTES) {
      notify('error', 'Choose a JPEG, PNG, or WebP cover up to 5 MB.');
      return;
    }
    setUploadingImage('cover');
    try {
      const dataUrl = await reencodeImage(file, LIMITS.COVER_WIDTH, 'image/webp', LIMITS.COVER_HEIGHT);
      const res = await adminApi.uploadAsset(draft.business_id, 'cover', dataUrl, '');
      updateDraft((p) => ({ ...p, cover_url: res.asset_url }));
      notify('success', 'Cover uploaded. Check the crop in Preview.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Cover upload failed');
    } finally {
      setUploadingImage(null);
    }
  };

  const handleMerchantQrUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !draft) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      notify('error', 'Merchant QR must be PNG, JPEG, or WebP.');
      return;
    }
    if (file.size > LIMITS.MAX_QR_ASSET_BYTES) {
      notify('error', 'Merchant QR image exceeds 500 KB limit.');
      return;
    }
    try {
      const dataUrl = await reencodeImage(file, 1024, 'image/png');
      const decoded = await decodeQrFromImageSource(dataUrl);
      setDecodedQrPreview(decoded);
      let qrHash: string | null = null;
      if (decoded) {
        const upi = parseUpiUri(decoded);
        if (upi?.upiId && draft.payment.upi_id && upi.upiId.toLowerCase() !== draft.payment.upi_id.toLowerCase()) {
          notify('error', `Uploaded QR decodes to ${upi.upiId}, which does not match entered UPI ID ${draft.payment.upi_id}.`);
          return;
        }
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(decoded));
        qrHash = Array.from(new Uint8Array(buf))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
      }
      const res = await adminApi.uploadAsset(draft.business_id, 'payment_qr', dataUrl, '', qrHash);
      updateDraft((p) => ({ ...p, payment: { ...p.payment, qr_image_url: res.asset_url } }));
      updateMeta({ qr_content_hash: qrHash });
      notify('success', decoded ? 'Merchant QR decoded, verified, and staged.' : 'Merchant QR staged (manual visual check required).');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'QR upload failed');
    }
  };

  const handleApprovePayment = async () => {
    if (!draft || !record) return;
    if (dirty) {
      const saved = await handleSaveDraft();
      if (!saved) return;
    }
    if (verificationNote.trim().length < 5) {
      notify('error', 'Enter a brief verification record (e.g. bank app screenshot / merchant confirmation).');
      return;
    }
    const proof = await requestReauth({
      action: 'payment_approval',
      businessId: draft.business_id,
      title: 'Approve Direct Merchant Payment',
      description: `Confirm UPI ID ${draft.payment.upi_id || '(QR/Link)'} for ${draft.business_name}. Changing payment details later invalidates this approval.`,
    });
    if (!proof) return;
    try {
      const updated = await adminApi.approvePayment(draft.business_id, {
        verification_record: verificationNote.trim(),
        qr_content_hash: meta?.qr_content_hash ?? null,
        reauth_proof: proof,
      });
      setRecord(updated);
      setMeta(structuredClone(updated.metadata));
      setValidationErrors(updated.validation_errors);
      notify('success', 'Payment destination fingerprint approved.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Approval failed');
    }
  };

  const handleDiscardDraft = async () => {
    if (!draft) return;
    try {
      await adminApi.discardDraft(draft.business_id);
      notify('info', 'Draft changes discarded.');
      await loadRecord(draft.business_id);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Discard failed');
    }
  };

  const addLink = () => {
    if (!draft || draft.links.length >= LIMITS.MAX_LINKS) return;
    const newItem: LinkItem = {
      id: crypto.randomUUID().toLowerCase(),
      type: 'website',
      label: 'Visit Website',
      description: null,
      url: 'https://example.com',
      order: draft.links.length,
      enabled: true,
    };
    updateDraft((p) => ({ ...p, links: [...p.links, newItem] }));
  };

  const moveLink = (idx: number, delta: -1 | 1) => {
    if (!draft) return;
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= draft.links.length) return;
    const copy = [...draft.links];
    const [removed] = copy.splice(idx, 1);
    if (!removed) return;
    copy.splice(nextIdx, 0, removed);
    updateDraft((p) => ({ ...p, links: copy.map((l, i) => ({ ...l, order: i })) }));
  };

  if (isNew) {
    return (
      <div className="max-w-xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Add Business</h1>
          <p className="text-sm text-slate-500 mt-1">
            Allocates a permanent immutable UUID v4 immediately as an unpublished draft.
          </p>
        </div>

        <form onSubmit={handleCreate} className="border border-slate-200 rounded-2xl bg-white p-6 space-y-4">
          <div>
            <label htmlFor="new-bname" className="block text-xs font-medium text-slate-700 mb-1.5">
              Business Name *
            </label>
            <input
              id="new-bname"
              type="text"
              required
              maxLength={100}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Malabar Timber & Craft"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label htmlFor="new-cat" className="block text-xs font-medium text-slate-700 mb-1.5">
              Category
            </label>
            <input
              id="new-cat"
              type="text"
              maxLength={100}
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              placeholder="e.g. Cafe, Clinic, Hardware Store"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label htmlFor="new-tag" className="block text-xs font-medium text-slate-700 mb-1.5">
              Tagline
            </label>
            <input
              id="new-tag"
              type="text"
              maxLength={100}
              value={newTagline}
              onChange={(e) => setNewTagline(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
            <div>
              <label htmlFor="new-owner" className="block text-xs font-medium text-slate-700 mb-1.5">
                Internal Owner Name (Private)
              </label>
              <input
                id="new-owner"
                type="text"
                maxLength={120}
                value={newOwnerName}
                onChange={(e) => setNewOwnerName(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label htmlFor="new-owner-contact" className="block text-xs font-medium text-slate-700 mb-1.5">
                Internal Owner Contact (Private)
              </label>
              <input
                id="new-owner-contact"
                type="text"
                maxLength={160}
                value={newOwnerContact}
                onChange={(e) => setNewOwnerContact(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-3">
            <Link
              to="/admin/businesses"
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 inline-flex items-center"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={creating || !newName.trim()}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-medium"
            >
              {creating ? 'Creating Draft...' : 'Create Draft'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="border border-red-200 bg-red-50 rounded-2xl p-6 text-sm text-red-800">
        {loadError}
      </div>
    );
  }

  if (!draft || !meta || !record) {
    return <div className="text-sm text-slate-500">Loading editor...</div>;
  }

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">{draft.business_name}</h1>
            {dirty && <span className="text-xs font-medium text-amber-700">Unsaved changes</span>}
          </div>
          <p className="text-xs font-mono text-slate-500">
            UUID: {draft.business_id} · Rev {record.metadata.draft_revision} · Status: {draft.status}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={`/admin/qr/${draft.business_id}`}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 hover:border-slate-300 text-xs font-medium text-slate-800 inline-flex items-center gap-1.5"
          >
            <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
            <span>QR Studio</span>
          </Link>
          {record.metadata.has_pending_draft && (
            <button
              type="button"
              disabled={uploadingImage !== null}
              onClick={handleDiscardDraft}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 hover:border-slate-300 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5"
            >
              <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Discard draft</span>
            </button>
          )}
          <button
            type="button"
            disabled={saving || uploadingImage !== null}
            onClick={() => void handleSaveDraft()}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{saving ? 'Saving...' : 'Save Draft'}</span>
          </button>
        </div>
      </div>

      {/* Validation Error Summary */}
      {validationErrors.length > 0 && (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 space-y-1">
          <p className="text-xs font-semibold text-red-900">Validation warnings before publish:</p>
          <ul className="list-disc pl-5 text-xs text-red-800 space-y-0.5">
            {validationErrors.map((err, idx) => (
              <li key={idx}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {/* 7 Editor Tabs */}
      <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-2xl w-fit" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeTab === t.id}
            onClick={() => setActiveTab(t.id)}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === t.id ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === 'identity' && (
        <div className="border border-slate-200 rounded-2xl bg-white p-6 space-y-4 max-w-2xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="ed-bname" className="block text-xs font-medium text-slate-700 mb-1.5">Business Name *</label>
              <input
                id="ed-bname"
                type="text"
                maxLength={100}
                value={draft.business_name}
                onChange={(e) => updateDraft((p) => ({ ...p, business_name: e.target.value }))}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label htmlFor="ed-cat" className="block text-xs font-medium text-slate-700 mb-1.5">Category</label>
              <input
                id="ed-cat"
                type="text"
                maxLength={100}
                value={draft.category ?? ''}
                onChange={(e) => updateDraft((p) => ({ ...p, category: e.target.value || null }))}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>
          </div>
          <div>
            <label htmlFor="ed-tag" className="block text-xs font-medium text-slate-700 mb-1.5">Tagline</label>
            <input
              id="ed-tag"
              type="text"
              maxLength={100}
              value={draft.tagline ?? ''}
              onChange={(e) => updateDraft((p) => ({ ...p, tagline: e.target.value || null }))}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label htmlFor="ed-desc" className="block text-xs font-medium text-slate-700 mb-1.5">Description</label>
            <textarea
              id="ed-desc"
              rows={3}
              maxLength={500}
              value={draft.description ?? ''}
              onChange={(e) => updateDraft((p) => ({ ...p, description: e.target.value || null }))}
              className="w-full p-3.5 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div className="pt-2 border-t border-slate-100 space-y-2">
            <label htmlFor="ed-logo-file" className="block text-xs font-medium text-slate-700">
              Logo (auto-resized to max 512px WebP, metadata stripped)
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <input
                id="ed-logo-file"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={saving || uploadingImage !== null}
                onChange={handleLogoUpload}
                className="text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-slate-200 file:bg-slate-50 file:text-xs file:font-medium"
              />
              {uploadingImage === 'logo' && <span role="status" className="text-xs text-slate-600">Uploading logo…</span>}
              {draft.logo_url && (
                <button
                  type="button"
                  disabled={saving || uploadingImage !== null}
                  onClick={() => updateDraft((p) => ({ ...p, logo_url: null }))}
                  className="text-xs text-red-700 hover:underline"
                >
                  Remove logo
                </button>
              )}
            </div>
            {draft.logo_url && (
              <p className="text-xs font-mono text-slate-500">Asset: {draft.logo_url}</p>
            )}
          </div>
          <div className="pt-2 border-t border-slate-100 space-y-2">
            <label htmlFor="ed-cover-file" className="block text-xs font-medium text-slate-700">
              Cover image (optional)
            </label>
            <p id="ed-cover-help" className="text-xs text-slate-600">
              For the best fit, use 1200 × 400 px. Other sizes are cropped to the center.
              Choose a JPEG, PNG, or WebP up to 5 MB.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <input
                id="ed-cover-file"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                aria-describedby="ed-cover-help"
                disabled={saving || uploadingImage !== null}
                onChange={handleCoverUpload}
                className="text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-slate-200 file:bg-slate-50 file:text-xs file:font-medium"
              />
              {uploadingImage === 'cover' && <span role="status" className="text-xs text-slate-600">Uploading cover…</span>}
              {draft.cover_url && (
                <button
                  type="button"
                  disabled={saving || uploadingImage !== null}
                  onClick={() => updateDraft((p) => ({ ...p, cover_url: null }))}
                  className="text-xs text-red-700 hover:underline"
                >
                  Remove cover
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'contact' && (
        <div className="border border-slate-200 rounded-2xl bg-white p-6 space-y-4 max-w-2xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="ed-phone" className="block text-xs font-medium text-slate-700 mb-1.5">Phone (E.164, e.g. +919847012345)</label>
              <input
                id="ed-phone"
                type="tel"
                value={draft.contact.phone ?? ''}
                onChange={(e) => updateDraft((p) => ({ ...p, contact: { ...p.contact, phone: e.target.value || null } }))}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono"
              />
            </div>
            <div>
              <label htmlFor="ed-wa" className="block text-xs font-medium text-slate-700 mb-1.5">WhatsApp (E.164)</label>
              <input
                id="ed-wa"
                type="tel"
                value={draft.contact.whatsapp ?? ''}
                onChange={(e) => updateDraft((p) => ({ ...p, contact: { ...p.contact, whatsapp: e.target.value || null } }))}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono"
              />
            </div>
            <div>
              <label htmlFor="ed-email" className="block text-xs font-medium text-slate-700 mb-1.5">Public Email</label>
              <input
                id="ed-email"
                type="email"
                value={draft.contact.email ?? ''}
                onChange={(e) => updateDraft((p) => ({ ...p, contact: { ...p.contact, email: e.target.value || null } }))}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label htmlFor="ed-hours" className="block text-xs font-medium text-slate-700 mb-1.5">Opening Hours</label>
              <input
                id="ed-hours"
                type="text"
                maxLength={200}
                value={draft.contact.opening_hours ?? ''}
                onChange={(e) => updateDraft((p) => ({ ...p, contact: { ...p.contact, opening_hours: e.target.value || null } }))}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>
          </div>
          <div>
            <label htmlFor="ed-addr" className="block text-xs font-medium text-slate-700 mb-1.5">Street Address</label>
            <input
              id="ed-addr"
              type="text"
              maxLength={300}
              value={draft.contact.address ?? ''}
              onChange={(e) => updateDraft((p) => ({ ...p, contact: { ...p.contact, address: e.target.value || null } }))}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label htmlFor="ed-mapurl" className="block text-xs font-medium text-slate-700 mb-1.5">Google Maps / Directions HTTPS URL</label>
            <input
              id="ed-mapurl"
              type="url"
              value={draft.contact.location_url ?? ''}
              onChange={(e) => updateDraft((p) => ({ ...p, contact: { ...p.contact, location_url: e.target.value || null } }))}
              placeholder="https://maps.google.com/?q=..."
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono"
            />
          </div>
        </div>
      )}

      {activeTab === 'links' && (
        <div className="space-y-4 max-w-3xl">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-500">
              {draft.links.length} / {LIMITS.MAX_LINKS} links. Drag or use Up/Down arrows to reorder.
            </p>
            <button
              type="button"
              onClick={addLink}
              disabled={draft.links.length >= LIMITS.MAX_LINKS}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add Link</span>
            </button>
          </div>

          {draft.links.length === 0 ? (
            <div className="border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500 bg-white">
              No links configured yet. Click "Add Link" to add social profiles, menus, reviews, or websites.
            </div>
          ) : (
            <div className="space-y-3">
              {draft.links.map((link, idx) => (
                <div
                  key={link.id}
                  draggable
                  onDragStart={() => setDragIndex(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragIndex === null || dragIndex === idx) return;
                    const copy = [...draft.links];
                    const [moved] = copy.splice(dragIndex, 1);
                    if (moved) {
                      copy.splice(idx, 0, moved);
                      updateDraft((p) => ({ ...p, links: copy.map((l, i) => ({ ...l, order: i })) }));
                    }
                    setDragIndex(null);
                  }}
                  className="border border-slate-200 rounded-2xl bg-white p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono text-slate-400">#{idx + 1}</span>
                      <select
                        aria-label={`Link ${idx + 1} type`}
                        value={link.type}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            links: p.links.map((l, i) => (i === idx ? { ...l, type: e.target.value as LinkType } : l)),
                          }))
                        }
                        className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 text-xs font-medium bg-white"
                      >
                        {LINK_TYPES.map((lt) => (
                          <option key={lt} value={lt}>
                            {LINK_TYPE_META[lt].label}
                          </option>
                        ))}
                      </select>
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer ml-2">
                        <input
                          type="checkbox"
                          checked={link.enabled}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              links: p.links.map((l, i) => (i === idx ? { ...l, enabled: e.target.checked } : l)),
                            }))
                          }
                        />
                        <span>Enabled</span>
                      </label>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveLink(idx, -1)}
                        aria-label={`Move link ${idx + 1} up`}
                        className="min-w-[36px] min-h-[36px] rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 disabled:opacity-30"
                      >
                        <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === draft.links.length - 1}
                        onClick={() => moveLink(idx, 1)}
                        aria-label={`Move link ${idx + 1} down`}
                        className="min-w-[36px] min-h-[36px] rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 disabled:opacity-30"
                      >
                        <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft((p) => ({
                            ...p,
                            links: p.links.filter((_, i) => i !== idx).map((l, i) => ({ ...l, order: i })),
                          }))
                        }
                        aria-label={`Delete link ${link.label}`}
                        className="min-w-[36px] min-h-[36px] rounded-lg border border-slate-200 flex items-center justify-center text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      aria-label={`Link ${idx + 1} label`}
                      maxLength={80}
                      value={link.label}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          links: p.links.map((l, i) => (i === idx ? { ...l, label: e.target.value } : l)),
                        }))
                      }
                      placeholder="Label"
                      className="min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs"
                    />
                    <input
                      type="text"
                      aria-label={`Link ${idx + 1} description`}
                      maxLength={120}
                      value={link.description ?? ''}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          links: p.links.map((l, i) =>
                            i === idx ? { ...l, description: e.target.value || null } : l,
                          ),
                        }))
                      }
                      placeholder="Optional subtitle"
                      className="min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs"
                    />
                    <input
                      type="text"
                      aria-label={`Link ${idx + 1} URL`}
                      maxLength={2048}
                      value={link.url}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          links: p.links.map((l, i) => (i === idx ? { ...l, url: e.target.value } : l)),
                        }))
                      }
                      placeholder={link.type === 'phone' ? '+919847012345' : link.type === 'email' ? 'hello@example.com' : link.type === 'wifi' ? 'Wi-Fi password' : link.type === 'custom' ? 'https://... or any text to copy' : 'https://...'}
                      className="min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs font-mono"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'theme' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 border border-slate-200 rounded-2xl bg-white p-6 space-y-5">
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-700">Curated WCAG AA Presets</p>
              <div className="flex flex-wrap gap-2">
                {THEME_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      updateDraft((p) => ({
                        ...p,
                        theme: {
                          background_color: preset.background_color,
                          font_color: preset.font_color,
                          font_family: preset.font_family,
                        },
                      }))
                    }
                    className="px-3 py-1.5 rounded-xl border border-slate-200 hover:border-slate-300 text-xs font-medium flex items-center gap-2"
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-slate-300"
                      style={{ backgroundColor: preset.background_color }}
                    />
                    <span>{preset.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="th-bg" className="block text-xs font-medium text-slate-700 mb-1.5">Hero Background Color</label>
                <div className="flex gap-2">
                  <input
                    type="color"
                    aria-label="Pick hero background color"
                    value={draft.theme.background_color}
                    onChange={(e) =>
                      updateDraft((p) => ({ ...p, theme: { ...p.theme, background_color: e.target.value.toUpperCase() } }))
                    }
                    className="w-11 h-11 shrink-0 rounded-lg border border-slate-200 p-1 bg-white cursor-pointer"
                  />
                  <input
                    id="th-bg"
                    type="text"
                    value={draft.theme.background_color}
                    onChange={(e) =>
                      updateDraft((p) => ({ ...p, theme: { ...p.theme, background_color: e.target.value } }))
                    }
                    className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border border-slate-200 font-mono text-sm"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="th-fg" className="block text-xs font-medium text-slate-700 mb-1.5">Hero Font Color</label>
                <div className="flex gap-2">
                  <input
                    type="color"
                    aria-label="Pick hero font color"
                    value={draft.theme.font_color}
                    onChange={(e) =>
                      updateDraft((p) => ({ ...p, theme: { ...p.theme, font_color: e.target.value.toUpperCase() } }))
                    }
                    className="w-11 h-11 shrink-0 rounded-lg border border-slate-200 p-1 bg-white cursor-pointer"
                  />
                  <input
                    id="th-fg"
                    type="text"
                    value={draft.theme.font_color}
                    onChange={(e) =>
                      updateDraft((p) => ({ ...p, theme: { ...p.theme, font_color: e.target.value } }))
                    }
                    className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border border-slate-200 font-mono text-sm"
                  />
                </div>
              </div>
            </div>

            <div>
              <label htmlFor="th-font" className="block text-xs font-medium text-slate-700 mb-1.5">Hero Font Family (Self-hosted)</label>
              <select
                id="th-font"
                value={draft.theme.font_family}
                onChange={(e) =>
                  updateDraft((p) => ({ ...p, theme: { ...p.theme, font_family: e.target.value as AllowedFont } }))
                }
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-sm"
              >
                {FONT_ALLOWLIST.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>

            <div
              className={`rounded-xl border p-3.5 text-xs flex items-start gap-2.5 ${
                contrastOk
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-red-200 bg-red-50 text-red-900'
              }`}
            >
              {contrastOk ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" aria-hidden="true" />
              )}
              <div>
                <p className="font-semibold">Contrast Ratio: {contrastRatio}:1 (WCAG AA requires 4.5:1)</p>
                {!contrastOk && <p className="mt-0.5">Publishing is blocked until contrast meets 4.5:1.</p>}
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 border border-slate-200 rounded-2xl bg-slate-50 p-6">
            <p className="text-xs font-medium text-slate-500 mb-3">Business card preview</p>
            <BusinessHero
              profile={draft}
              previewMode
              canonicalUrl={buildCanonicalProfileUrl(import.meta.env.VITE_PUBLIC_ORIGIN || DEFAULT_PUBLIC_ORIGIN, draft.business_id)}
            />
          </div>
        </div>
      )}

      {activeTab === 'payment' && (
        <div className="border border-slate-200 rounded-2xl bg-white p-6 space-y-5 max-w-2xl">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Direct Merchant UPI Configuration</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Loom never intercepts or verifies transactions. Reapproval is required whenever any field below changes.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.payment.enabled}
                onChange={(e) =>
                  updateDraft((p) => ({ ...p, payment: { ...p.payment, enabled: e.target.checked } }))
                }
              />
              <span>Enable Payment</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="pay-payee" className="block text-xs font-medium text-slate-700 mb-1.5">Verified Payee Name</label>
              <input
                id="pay-payee"
                type="text"
                maxLength={100}
                value={draft.payment.payee_name ?? ''}
                onChange={(e) =>
                  updateDraft((p) => ({ ...p, payment: { ...p.payment, payee_name: e.target.value || null } }))
                }
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label htmlFor="pay-vpa" className="block text-xs font-medium text-slate-700 mb-1.5">Merchant UPI ID (VPA)</label>
              <input
                id="pay-vpa"
                type="text"
                value={draft.payment.upi_id ?? ''}
                onChange={(e) =>
                  updateDraft((p) => ({ ...p, payment: { ...p.payment, upi_id: e.target.value || null } }))
                }
                placeholder="merchant@bank"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono"
              />
            </div>
          </div>

          <div>
            <label htmlFor="pay-url" className="block text-xs font-medium text-slate-700 mb-1.5">Optional Verified Payment HTTPS URL</label>
            <input
              id="pay-url"
              type="url"
              value={draft.payment.payment_url ?? ''}
              onChange={(e) =>
                updateDraft((p) => ({ ...p, payment: { ...p.payment, payment_url: e.target.value || null } }))
              }
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono"
            />
          </div>

          <div className="pt-2 border-t border-slate-100 space-y-2">
            <label htmlFor="pay-qr-file" className="block text-xs font-medium text-slate-700">
              Merchant-Issued Static UPI QR (Lossless PNG, decoded with jsQR, max 500 KB)
            </label>
            <input
              id="pay-qr-file"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleMerchantQrUpload}
              className="text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-slate-200 file:bg-slate-50 file:text-xs file:font-medium"
            />
            {decodedQrPreview && (
              <p className="text-xs font-mono text-emerald-700 break-all">Decoded QR payload: {decodedQrPreview}</p>
            )}
            {draft.payment.qr_image_url && (
              <div className="flex items-center gap-3">
                <span className="text-xs font-mono text-slate-500">Asset: {draft.payment.qr_image_url}</span>
                <button
                  type="button"
                  onClick={() => updateDraft((p) => ({ ...p, payment: { ...p.payment, qr_image_url: null } }))}
                  className="text-xs text-red-700 hover:underline"
                >
                  Remove QR
                </button>
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">Merchant Verification & Approval</span>
              {record.payment_verified && !dirty ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  Approved ({record.metadata.approval_timestamp?.slice(0, 10)})
                </span>
              ) : (
                <span className="text-xs font-medium text-amber-700">Approval required before publishing</span>
              )}
            </div>
            <div>
              <label htmlFor="pay-ver-rec" className="block text-xs font-medium text-slate-700 mb-1.5">
                Verification Record (how recipient was verified with business owner)
              </label>
              <input
                id="pay-ver-rec"
                type="text"
                value={verificationNote}
                onChange={(e) => setVerificationNote(e.target.value)}
                placeholder="e.g. Verified bank passbook + test scan with owner on 2026-12-10"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <button
              type="button"
              onClick={handleApprovePayment}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium"
            >
              Save & Approve Payment Fingerprint
            </button>
          </div>
        </div>
      )}

      {activeTab === 'notes' && (
        <div className="border border-slate-200 rounded-2xl bg-white p-6 space-y-4 max-w-2xl">
          <p className="text-xs text-slate-500">
            Stored strictly in private <code className="font-mono">admin-data/</code> outside public static output.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="note-owner" className="block text-xs font-medium text-slate-700 mb-1.5">Owner Name</label>
              <input
                id="note-owner"
                type="text"
                value={meta.owner_name ?? ''}
                onChange={(e) => updateMeta({ owner_name: e.target.value || null })}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label htmlFor="note-contact" className="block text-xs font-medium text-slate-700 mb-1.5">Owner Private Contact</label>
              <input
                id="note-contact"
                type="text"
                value={meta.owner_contact ?? ''}
                onChange={(e) => updateMeta({ owner_contact: e.target.value || null })}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>
          </div>
          <div>
            <label htmlFor="note-text" className="block text-xs font-medium text-slate-700 mb-1.5">Internal Notes</label>
            <textarea
              id="note-text"
              rows={4}
              value={meta.internal_notes}
              onChange={(e) => updateMeta({ internal_notes: e.target.value })}
              className="w-full p-3.5 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div className="flex flex-wrap gap-6 pt-2">
            <label className="inline-flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={meta.qr_delivered}
                onChange={(e) => updateMeta({ qr_delivered: e.target.checked })}
              />
              <span>Physical QR Delivered</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={meta.analytics_enabled}
                onChange={(e) => updateMeta({ analytics_enabled: e.target.checked })}
              />
              <span>Collect Aggregate Analytics</span>
            </label>
          </div>
        </div>
      )}

      {activeTab === 'preview' && (
        <div className="space-y-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            Isolated live-renderer preview — analytics tracking and real mobile UPI intents are disabled here.
          </div>
          <div className="border border-slate-200 rounded-3xl overflow-hidden bg-white">
            <BusinessProfileRenderer profile={draft} previewMode />
          </div>
        </div>
      )}
    </div>
  );
}
