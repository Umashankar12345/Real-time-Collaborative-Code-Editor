const crypto = require('crypto');
const { getJwtSecret } = require('../config/jwt');

const getEncryptionKey = () => {
  const baseSecret = process.env.GITHUB_TOKEN_SECRET || getJwtSecret();
  return crypto.scryptSync(baseSecret, 'codecollab-github-token-salt', 32);
};

const encryptSecret = (plaintext) => {
  if (!plaintext) return '';
  const iv = crypto.randomBytes(12);
  const key = getEncryptionKey();
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
};

const decryptSecret = (ciphertext) => {
  if (!ciphertext || !ciphertext.includes(':')) return '';
  const [ivHex, tagHex, dataHex] = ciphertext.split(':');
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
};

module.exports = { encryptSecret, decryptSecret };
