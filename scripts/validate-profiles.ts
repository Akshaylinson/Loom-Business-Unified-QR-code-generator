import fs from 'node:fs';
import path from 'node:path';
import { LIMITS } from '../src/shared/constants';
import { PublicJsonSchema } from '../src/shared/schemas';
import { isValidLocalAssetPath, isValidUuid } from '../src/shared/utils';

const root = process.cwd();
const businessesDir = path.resolve(root, 'public/businesses');
const distDir = path.resolve(root, 'dist');

let failures = 0;

function fail(msg: string) {
  console.error(`FAIL: ${msg}`);
  failures++;
}

if (!fs.existsSync(businessesDir)) {
  console.log('No public/businesses directory present; skipping.');
  process.exit(0);
}

const files = fs.readdirSync(businessesDir).filter((f) => f.endsWith('.json'));
for (const file of files) {
  const fullPath = path.resolve(businessesDir, file);
  const expectedId = file.replace(/\.json$/, '');
  if (!isValidUuid(expectedId)) {
    fail(`${file}: filename is not a valid lowercase canonical UUID`);
    continue;
  }

  const stat = fs.statSync(fullPath);
  if (stat.size > LIMITS.MAX_JSON_BYTES) {
    fail(`${file}: exceeds ${LIMITS.MAX_JSON_BYTES} byte limit (${stat.size} bytes)`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(fullPath, 'utf-8'));
  } catch (err) {
    fail(`${file}: invalid JSON (${err instanceof Error ? err.message : 'parse error'})`);
    continue;
  }

  const res = PublicJsonSchema.safeParse(parsed);
  if (!res.success) {
    fail(`${file}: schema validation failed -> ${res.error.issues.map((i) => i.message).join('; ')}`);
    continue;
  }

  if (res.data.business_id !== expectedId) {
    fail(`${file}: business_id (${res.data.business_id}) does not match filename (${expectedId})`);
  }

  if (res.data.status === 'active') {
    for (const assetUrl of [res.data.logo_url, res.data.cover_url, res.data.payment.qr_image_url]) {
      if (assetUrl && isValidLocalAssetPath(assetUrl)) {
        const assetFile = path.resolve(root, 'public', assetUrl.replace(/^\//, ''));
        if (!fs.existsSync(assetFile)) {
          fail(`${file}: referenced local asset does not exist -> ${assetUrl}`);
        }
      }
    }
  }
}

// Verify dist/ never includes private admin-data or secrets
if (fs.existsSync(distDir)) {
  const forbidden = ['admin-data', '.dev.vars', '.env'];
  for (const name of forbidden) {
    if (fs.existsSync(path.resolve(distDir, name))) {
      fail(`dist/ contains forbidden private path: ${name}`);
    }
  }
}

if (failures > 0) {
  console.error(`\nProfile validation failed with ${failures} error(s).`);
  process.exit(1);
}

console.log(`Validated ${files.length} public business profile(s) cleanly.`);
