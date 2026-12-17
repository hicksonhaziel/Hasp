import {randomBytes} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const secret = () => randomBytes(32).toString('hex');
const password = secret();
const settings = {
  HASP_PREIMAGE_KEY_HEX: secret(),
  HASP_SESSION_SECRET: secret(),
  HASP_CHECKIN_HMAC_SECRET: secret(),
  DATABASE_URL: 'postgresql://hasp:' + password + '@127.0.0.1:5433/hasp',
};
let content = readFileSync(resolve(root, '.env.example'), 'utf8');
for (const [key, value] of Object.entries(settings)) {
  const line = new RegExp('^' + key + '=.*$', 'm');
  if (!line.test(content)) throw Error('Missing template setting ' + key);
  content = content.replace(line, key + '=' + value);
}
content += '\nPOSTGRES_PASSWORD=' + password + '\nFIBER_SECRET_KEY_PASSWORD=' + secret() + '\n';
try {
  writeFileSync(resolve(root, '.env'), content, {flag: 'wx', mode: 0o600});
  console.log('Created .env for a fresh local database. Keep these keys private.');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.log('Kept your existing .env. Check the local setup guide before starting services.');
}
