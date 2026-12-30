const rawApiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000';
export const API_BASE_URL = rawApiUrl.replace(/\/+$/, '');
export const WS_BASE_URL = API_BASE_URL.replace(/^http/, 'ws');
