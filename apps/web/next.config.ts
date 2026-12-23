import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Zasady dla agentów są w CLAUDE.md; Next nie ma dopisywać własnych plików.
  agentRules: false,
  experimental: { agentUpgrade: false },
  transpilePackages: ['@osada/db', '@osada/game-core', '@osada/game-data'],
};

export default nextConfig;
