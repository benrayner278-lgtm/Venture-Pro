import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async rewrites() {
    const api = process.env.API_PROXY_URL
      || (process.env.NODE_ENV === 'development' ? 'http://127.0.0.1:3001' : 'https://venture-pro-production.up.railway.app');
    return [{ source: '/api/:path*', destination: `${api.replace(/\/$/, '')}/api/:path*` }];
  },
  async redirects() {
    // Short links for Mum's Instagram launch. Each one lands on the home page with its own tags, so sign-ups can be traced back.
    const launch = '/?utm_source=instagram&utm_medium=social&utm_campaign=launch&utm_content=';
    return [
      { source: '/pricing', destination: '/#pricing', permanent: false },
      { source: '/mum', destination: `${launch}mum_shortlink`, permanent: false },
      { source: '/mum-bio', destination: `${launch}mum_bio`, permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Content-Security-Policy', value: "default-src 'self'; script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'self' https:; frame-src https://challenges.cloudflare.com; base-uri 'self'; frame-ancestors 'none'" },
        ],
      },
    ];
  },
};

export default nextConfig;
