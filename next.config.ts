import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Build failures must be real failures. Type errors are caught by `npm run
  // typecheck` in CI before the build runs, so no escape hatch is configured here.
};

export default nextConfig;
