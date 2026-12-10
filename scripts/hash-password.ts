import { hashPasswordPbkdf2 } from '../worker/src/auth';

const password = process.argv[2];
if (!password || password.length < 10) {
  console.error('Usage: npm run hash:password -- "<strong-password-min-10-chars>"');
  process.exit(1);
}

hashPasswordPbkdf2(password)
  .then((hash) => {
    console.log('Generated ADMIN_PASSWORD_HASH (PBKDF2-HMAC-SHA256):');
    console.log(hash);
  })
  .catch((err) => {
    console.error('Failed to hash password:', err);
    process.exit(1);
  });
