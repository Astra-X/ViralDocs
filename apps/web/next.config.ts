import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@viraldocs/shared'],
  turbopack: {
    resolveAlias: {
      canvas: './src/lib/empty-canvas.ts',
    },
  },
  webpack: (config) => {
    config.resolve.alias = {
      ...(config.resolve.alias ?? {}),
      canvas: false,
    };
    return config;
  },
};

export default nextConfig;
