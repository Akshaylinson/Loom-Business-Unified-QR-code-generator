import { z } from 'zod';
import {
  PRODUCTS,
  CHIPS,
  CHIP_BYTES,
  TAG_ID,
  nfcDestination,
  canApply,
  ndefBytes,
  type TapTag,
} from '../../src/shared/nfc';
import type { D1DatabaseLike } from './analyticsDb';

export const Registration = z
  .object({
    requestId: z.string().uuid(),
    unit_cost_inr: z.number().min(0).max(1000000).nullable().default(null),
    label: z.string().trim().min(1).max(100),
    product: z.enum(PRODUCTS),
    chip: z.enum(CHIPS),
    capacity: z.number().int().positive().max(65535).optional(),
    notes: z.string().trim().max(500).default(''),
    placement: z.string().trim().max(100).default(''),
  })
  .strict()
  .refine((v) => v.chip !== 'Other NDEF' || v.capacity !== undefined, 'Enter the tag capacity.');
export const TagChange = z
  .object({
    action: z.enum(['write', 'manual', 'verify', 'lock', 'distribute', 'deactivate', 'replace']),
    revision: z.number().int().positive(),
    observed: z.string().max(2048).optional(),
  })
  .strict();

export async function registerTag(
  db: D1DatabaseLike,
  origin: string,
  business: string,
  data: z.infer<typeof Registration>,
) {
  const id = 'NFC-' + crypto.randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase();
  const destination = nfcDestination(origin, business, id);
  const capacity = data.chip === 'Other NDEF' ? data.capacity! : CHIP_BYTES[data.chip];
  const created = await db
    .prepare(
      `INSERT INTO nfc_tags(id,business_id,destination,label,product,chip,capacity,placement,notes,created_at,unit_cost_inr,registration_key)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(business_id,registration_key) DO NOTHING RETURNING *`,
    )
    .bind(
      id,
      business,
      destination,
      data.label,
      data.product,
      data.chip,
      capacity,
      data.placement,
      data.notes,
      new Date().toISOString(),
      data.unit_cost_inr,
      data.requestId,
    )
    .first<TapTag>();
  return (
    created ??
    (await db
      .prepare('SELECT * FROM nfc_tags WHERE business_id=? AND registration_key=?')
      .bind(business, data.requestId)
      .first<TapTag>())
  );
}
export async function updateTag(
  db: D1DatabaseLike,
  origin: string,
  business: string,
  id: string,
  change: z.infer<typeof TagChange>,
) {
  if (!TAG_ID.test(id)) return null;
  const tag = await db
    .prepare('SELECT * FROM nfc_tags WHERE business_id=? AND id=?')
    .bind(business, id)
    .first<TapTag>();
  if (!tag || tag.revision !== change.revision || !canApply(tag, change.action)) return null;
  const action = change.action;
  if (
    ['write', 'verify', 'lock', 'manual'].includes(action) &&
    (tag.destination !== nfcDestination(origin, business, id) || ndefBytes(tag.destination) > tag.capacity)
  )
    return null;
  if (['verify', 'manual', 'lock'].includes(action) && change.observed !== tag.destination) return null;
  const states = {
    write: 'written',
    manual: 'verified',
    verify: 'verified',
    lock: 'locked',
    distribute: 'distributed',
    deactivate: 'inactive',
    replace: 'replaced',
  };
  const verification =
    action === 'write'
      ? 'none'
      : action === 'manual'
        ? 'manual'
        : action === 'verify'
          ? 'readback'
          : tag.verification;
  const programmed =
    action === 'write' || (action === 'manual' && !tag.programmed_at)
      ? new Date().toISOString()
      : tag.programmed_at;
  return db
    .prepare(
      `UPDATE nfc_tags SET status=?,verification=?,programmed_at=?,locked=?,revision=revision+1
    WHERE business_id=? AND id=? AND revision=? RETURNING *`,
    )
    .bind(
      states[action],
      verification,
      programmed,
      action === 'lock' ? 1 : tag.locked,
      business,
      id,
      change.revision,
    )
    .first<TapTag>();
}
