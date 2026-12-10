import { existsSync } from 'node:fs';
import path from 'node:path';

// Local development reads apps/api/.env: from the current folder, or else beside this file's package,
// so scripts run from other workspaces (evals) find it too without relying on Prisma loading it.
// On Railway there is no file; variables come from the service settings.
// Values already in the environment win over the file.
const file = ['.env', path.join(__dirname, '../.env')].find((f) => existsSync(f));
if (file) process.loadEnvFile(file);
