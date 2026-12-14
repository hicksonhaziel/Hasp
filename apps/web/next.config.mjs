/** @type {import('next').NextConfig} */
const nextConfig = {
  modularizeImports: {
    "@phosphor-icons/react": { transform: "@phosphor-icons/react/dist/csr/{{member}}", skipDefaultConversion: true },
  },
  devIndicators: false,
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
    return [
      { source: '/s4-spike', headers: wasmIsolationHeaders },
      { source: '/wallet', headers: wasmIsolationHeaders },
      { source: '/commitments/:path*', headers: wasmIsolationHeaders },
      { source: '/events/:path*/confirm', headers: wasmIsolationHeaders },
    ];
  },
};

export default nextConfig;
