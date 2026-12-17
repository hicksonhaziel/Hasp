/** @type {import('next').NextConfig} */
const nextConfig = {
  modularizeImports: {
    "@phosphor-icons/react": { transform: "@phosphor-icons/react/dist/csr/{{member}}", skipDefaultConversion: true },
  },
  devIndicators: false,
  env: {
    NEXT_PUBLIC_FIBER_HOST: process.env.HASP_API_ORIGIN
      ? new URL(process.env.HASP_API_ORIGIN).hostname : 'hasp-api-production.up.railway.app',
  },
  async rewrites(){
    const api=process.env.HASP_API_ORIGIN;
    if(!api)return [];
    if(new URL(api).protocol!=='https:'||new URL(api).origin!==api)throw Error('Expected an HTTPS API origin');
    return [{source:'/api/:path*',destination:api+'/api/:path*'}];
  },
  transpilePackages: ['@hasp/ui'],
  async headers() {
    const wasmIsolationHeaders = [
      { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
      { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' },
    ];
    // Google Identity Services on HTTP localhost requires the page referrer.
    const googleDevHeaders = process.env.NODE_ENV === 'development'
      ? ['/organiser/login', '/events/:slug'].map(source => ({
          source, headers: [{key:'Referrer-Policy', value:'no-referrer-when-downgrade'}],
        }))
      : [];
    return [
      {source:'/:path*',headers:[
        {key:'X-Content-Type-Options',value:'nosniff'},
        {key:'Referrer-Policy',value:'strict-origin-when-cross-origin'},
        {key:'Permissions-Policy',value:'microphone=(), geolocation=(), camera=(self)'},
      ]},
      {source:'/:path((?!embed/).*)',headers:[
        {key:'Content-Security-Policy',value:"frame-ancestors 'none'; object-src 'none'; base-uri 'self'"},
      ]},
      ...googleDevHeaders,
      { source: '/s4-spike', headers: wasmIsolationHeaders },
      { source: '/wallet', headers: wasmIsolationHeaders },
      { source: '/commitments/:path*', headers: wasmIsolationHeaders },
      { source: '/events/:path*/confirm', headers: wasmIsolationHeaders },
    ];
  },
};

export default nextConfig;
