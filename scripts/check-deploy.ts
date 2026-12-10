import { PublicJsonSchema } from '../src/shared/schemas';
import { isValidUuid } from '../src/shared/utils';

const origin = (process.argv[2] || process.env.PUBLIC_ORIGIN || 'http://localhost:3000').replace(/\/+$/, '');
const uuid = process.argv[3] || '550e8400-e29b-41d4-a716-446655440000';

if (!isValidUuid(uuid)) {
  console.error('Invalid business UUID:', uuid);
  process.exit(1);
}

const url = `${origin}/businesses/${uuid}.json?verify=${Date.now()}`;
console.log(`Verifying canonical profile at ${url}...`);

fetch(url, { headers: { Accept: 'application/json' } })
  .then(async (res) => {
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const json = await res.json();
    const parsed = PublicJsonSchema.safeParse(json);
    if (!parsed.success) {
      throw new Error('Schema validation failed on deployed JSON');
    }
    console.log(`Verified live profile: ${parsed.data.business_id} (${parsed.data.status})`);
  })
  .catch((err) => {
    console.error('Live verification failed:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
