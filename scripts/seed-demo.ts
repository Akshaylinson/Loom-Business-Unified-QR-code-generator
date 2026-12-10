import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const businessesDir = path.resolve(root, 'public/businesses');
const metaDir = path.resolve(root, 'admin-data/businesses');

fs.mkdirSync(businessesDir, { recursive: true });
fs.mkdirSync(metaDir, { recursive: true });

console.log('Demo fixtures already seeded in public/businesses/ and admin-data/businesses/.');
console.log('Verify with: npm run validate:profiles');
