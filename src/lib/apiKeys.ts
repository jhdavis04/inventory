import { createHash, randomBytes } from 'node:crypto';

// Only the SHA-256 hash is stored. The key itself is shown to the user once.
// Looking a key up by its hash is safe here because the key is 192 random bits.
export const newApiKey = () => `site_${randomBytes(24).toString('base64url')}`;
export const hashApiKey = (key: string) => createHash('sha256').update(key).digest('hex');