/** @type {import('next').NextConfig} */
const nextConfig = {
  devIndicators: { appIsrStatus: false, buildActivity: false },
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
