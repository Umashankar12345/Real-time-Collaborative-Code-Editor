export const SUPPORTED_LANGUAGES = [
  { id: 'javascript', label: 'JavaScript' },
  { id: 'typescript', label: 'TypeScript' },
  { id: 'python', label: 'Python' },
  { id: 'java', label: 'Java' },
  { id: 'c', label: 'C' },
  { id: 'cpp', label: 'C++' },
  { id: 'csharp', label: 'C#' },
  { id: 'php', label: 'PHP' },
  { id: 'html', label: 'HTML' },
  { id: 'css', label: 'CSS' },
  { id: 'json', label: 'JSON' },
  { id: 'sql', label: 'SQL' },
  { id: 'go', label: 'Go' },
  { id: 'rust', label: 'Rust' },
];

export const getLanguageLabel = (langId) => {
  if (!langId) return 'Plain Text';
  const match = SUPPORTED_LANGUAGES.find((l) => l.id === langId.toLowerCase());
  return match ? match.label : langId.toUpperCase();
};

const EXTENSION_MAP = {
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  py: 'python',
  java: 'java',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  cs: 'csharp',
  php: 'php',
  html: 'html',
  htm: 'html',
  css: 'css',
  scss: 'css',
  json: 'json',
  sql: 'sql',
  go: 'go',
  rs: 'rust',
};

export const detectLanguageFromFilename = (filename = '') => {
  const parts = filename.trim().toLowerCase().split('.');
  if (parts.length < 2) return 'javascript';
  const ext = parts.pop();
  return EXTENSION_MAP[ext] || 'javascript';
};
