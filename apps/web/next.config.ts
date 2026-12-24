import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

// Next czyta .env tylko z apps/web, a nasz leży w katalogu głównym repo.
const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const nextConfig: NextConfig = {
  // Zasady dla agentów są w CLAUDE.md; Next nie ma dopisywać własnych plików.
  agentRules: false,
  experimental: { agentUpgrade: false },
  transpilePackages: ['@osada/db', '@osada/game-core', '@osada/game-data'],
};

const withNextIntl = createNextIntlPlugin();

export default withNextIntl(nextConfig);
