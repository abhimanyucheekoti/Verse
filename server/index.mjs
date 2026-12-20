import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createTranslator } from './translation.mjs';
import { createQuotaLedger, createRateLimiter } from './quota.mjs';
import { createHandler } from './http.mjs';

const dailyCharacters = Number(process.env.DAILY_TRANSLATION_CHARACTERS ?? 100_000);
if (!Number.isSafeInteger(dailyCharacters) || dailyCharacters <= 0) throw new Error('DAILY_TRANSLATION_CHARACTERS must be a positive integer.');
const reserve = createQuotaLedger({ file: process.env.QUOTA_FILE ?? fileURLToPath(new URL('./data/usage.json', import.meta.url)), dailyCharacters });
const translate = createTranslator({ baseUrl: process.env.LIBRETRANSLATE_URL ?? 'http://127.0.0.1:5000', reserve });
const handler = createHandler({
  translate, getLanguages: translate.languages, checkRate: createRateLimiter(),
  allowedOrigins: (process.env.ALLOWED_ORIGINS ?? 'http://localhost:5173').split(',').map(origin => origin.trim()).filter(Boolean),
});
const server = createServer(handler);
server.requestTimeout = 15_000; server.headersTimeout = 10_000;
server.on('error', () => { console.error('Translation server could not start. Check the port and permissions.'); process.exitCode = 1; });
server.listen(Number(process.env.PORT ?? 8080), process.env.HOST ?? '0.0.0.0', () => console.log('Verse translation service is listening.'));
