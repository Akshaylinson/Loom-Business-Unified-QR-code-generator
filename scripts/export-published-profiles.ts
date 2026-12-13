import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { LIMITS } from '../src/shared/constants';
import { PublicJsonSchema } from '../src/shared/schemas';
import { isValidLocalAssetPath, isValidUuid } from '../src/shared/utils';

// Export an allowlisted snapshot into a new directory before replacing any live files.
const [published, staged, output] = process.argv.slice(2);
if (!published || !staged || !output) throw new Error('Expected published checkout, staged checkout and new output directory');
fs.mkdirSync(output);
for (const dir of ['businesses', 'assets/businesses']) {
  fs.mkdirSync(path.join(output, dir), { recursive: true });
}

function readPublicFile(root: string, relative: string): Buffer {
  const file = path.join(fs.realpathSync(root), 'public', relative);
  if (fs.realpathSync(file) !== file || !fs.statSync(file).isFile()) {
    throw new Error(`Expected a regular public file: ${relative}`);
  }
  return fs.readFileSync(file);
}

const profiles = fs.readdirSync(path.join(published, 'public/businesses')).filter(file => file.endsWith('.json'));
for (const file of profiles) {
  const id = file.slice(0, -5);
  if (!isValidUuid(id)) throw new Error(`Invalid profile filename: ${file}`);
  const json = readPublicFile(published, `businesses/${file}`);
  if (json.length > LIMITS.MAX_JSON_BYTES) throw new Error(`Oversized profile: ${file}`);
  const profile = PublicJsonSchema.parse(JSON.parse(json.toString('utf8')));
  if (profile.business_id !== id) throw new Error(`Mismatched business ID: ${file}`);

  if (profile.status === 'active') {
    for (const url of [profile.logo_url, profile.cover_url, profile.payment.qr_image_url]) {
      if (!url || !isValidLocalAssetPath(url)) continue;
      const relative = url.slice(1);
      let bytes: Buffer;
      try {
        bytes = readPublicFile(published, relative);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
        // The Worker stages uploads separately. Only recover the exact bytes
        // identified by this business's already-published content-hashed URL.
        if (!relative.startsWith(`assets/businesses/${id}/`)) throw err;
        bytes = readPublicFile(staged, relative);
        const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 24);
        if (path.parse(relative).name !== hash) throw new Error(`Staged asset hash mismatch: ${relative}`);
      }
      const target = path.join(output, relative);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, bytes);
    }
  }
  fs.writeFileSync(path.join(output, 'businesses', file), JSON.stringify(profile, null, 2));
}
console.log(`Exported ${profiles.length} published profiles.`);
