export const API =
  process.env.NEXT_PUBLIC_API_URL ||
  process.env.API_URL ||
  (process.env.NODE_ENV === 'production' ? 'https://gmail-app-w-sq-g.fly.dev' : 'http://localhost:4000');
