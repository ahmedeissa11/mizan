import path from 'node:path';

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ['mpg123-decoder'],
  // The PDF report embeds Amiri at runtime, so the font files have to ship with the function.
  outputFileTracingIncludes: { '/api/batches/[id]/report': ['./assets/fonts/*.ttf'] },
  experimental: { serverActions: { bodySizeLimit: '8mb' } },
  webpack: (config) => {
    config.resolve.alias['@'] = path.resolve(process.cwd());
    return config;
  },
  turbopack: { resolveAlias: { '@/*': './*' } }
};
export default nextConfig;
