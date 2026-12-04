const BASE_URL = import.meta.env.VITE_API_URL || '';

export function resolveAssetUrl(url) {
  if (!url) return '';
  if (
    url.startsWith('data:') ||
    url.startsWith('blob:') ||
    url.startsWith('http://') ||
    url.startsWith('https://')
  ) {
    return url;
  }
  return `${BASE_URL}${url}`;
}

export default BASE_URL;
