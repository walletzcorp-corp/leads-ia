/** @type {import('next').NextConfig} */
const API = process.env.API_INTERNAL_URL ?? 'http://localhost:4010';
export default {
  reactStrictMode: true,
  poweredByHeader: false,
  // Mantém o front e a API na mesma origem (cookie httpOnly de sessão, sem CORS no navegador).
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${API}/api/:path*` }];
  },
};
