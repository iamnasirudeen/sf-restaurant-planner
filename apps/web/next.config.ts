import path from 'node:path';
import type { NextConfig } from 'next';

const config: NextConfig = {
  // Self-contained server for the Docker image.
  output: 'standalone',
  // Trace files from the monorepo root so workspace packages end up in the standalone build.
  outputFileTracingRoot: path.join(__dirname, '../../'),
  transpilePackages: ['@planner/shared'],
};

export default config;
