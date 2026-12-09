const rawApiUrl = import.meta.env.VITE_API_URL;

if (
  typeof rawApiUrl !== 'string' ||
  (!rawApiUrl.startsWith('http://') && !rawApiUrl.startsWith('https://'))
) {
  throw new Error(
    'VITE_API_URL is missing or invalid. It must be an absolute URL starting with http:// or https://.',
  );
}

export const API_URL = rawApiUrl;
