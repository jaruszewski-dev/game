import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const nextConfig: NextConfig = {
  // Zasady dla agentów są w CLAUDE.md; Next nie ma dopisywać własnych plików.
  agentRules: false,
  experimental: { agentUpgrade: false },
  transpilePackages: ['@osada/db', '@osada/game-core', '@osada/game-data'],
};

const withNextIntl = createNextIntlPlugin();

export default withNextIntl(nextConfig);
