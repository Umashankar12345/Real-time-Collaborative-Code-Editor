const getJwtSecret = () => {
  const secret = process.env.JWT_SECRET;
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd) {
    if (!secret || secret === 'supersecretjwtkey' || secret.length < 32) {
      throw new Error('FATAL: JWT_SECRET must be set to a strong secret (>= 32 characters) in production.');
    }
    return secret;
  }

  return secret || 'dev-only-codecollab-jwt-secret-change-in-production';
};

module.exports = { getJwtSecret };
