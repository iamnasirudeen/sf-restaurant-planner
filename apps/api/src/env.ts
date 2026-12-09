import { existsSync } from 'node:fs';

// Local development reads apps/api/.env. On Railway, variables come from the service settings.
// Values already in the environment win over the file.
if (existsSync('.env')) {
  process.loadEnvFile('.env');
}
