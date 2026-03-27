/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: 'standalone',
  // Keep Next's default dist dir (.next). Custom dev dist dirs have caused
  // intermittent manifest/trace file races on Windows.
  experimental: {
    optimizePackageImports: ['@azure/msal-browser', '@azure/msal-react'],
  },
  env: {
    NEXT_PUBLIC_GATEWAY_URL: process.env.NEXT_PUBLIC_GATEWAY_URL || 'http://localhost:3001',
  },
  // Exclude example directory from compilation
  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
      };
    }
    return config;
  },
}

module.exports = nextConfig

