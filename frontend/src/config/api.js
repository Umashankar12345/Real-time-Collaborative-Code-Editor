const rawApiUrl = (import.meta.env.VITE_API_URL || '').trim() || 'http://localhost:5000';
export const API_BASE_URL = rawApiUrl.replace(/\/+$/, '');
export const WS_BASE_URL = API_BASE_URL.replace(/^http/, 'ws');

const isValidHttpUrl = (url) => {
  if (!url || /[<>]/.test(url) || /your-backend-url/i.test(url)) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

export const IS_BACKEND_CONFIGURED = isValidHttpUrl(API_BASE_URL);
