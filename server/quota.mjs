import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { ServiceError } from './translation.mjs';

// One process and one persistent volume. A distributed deployment must replace
// this with a shared transactional quota store before scaling beyond one instance.
export function createQuotaLedger({ file, dailyCharacters = 100_000, now = () => new Date() }) {
  let queue = Promise.resolve();
  return function reserve(characters) {
    const task = queue.then(async () => {
      const day = now().toISOString().slice(0, 10);
      let ledger;
      try { ledger = JSON.parse(await readFile(file, 'utf8')); }
      catch (error) { if (error.code === 'ENOENT') ledger = { day, used: 0 }; else throw new ServiceError(503, 'Translation quota storage is unavailable.'); }
      if (typeof ledger.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(ledger.day) || !Number.isSafeInteger(ledger.used) || ledger.used < 0 || !Number.isSafeInteger(characters) || characters < 0) throw new ServiceError(503, 'Translation quota storage is invalid.');
      if (ledger.day !== day) ledger = { day, used: 0 };
      if (ledger.used + characters > dailyCharacters) throw new ServiceError(429, 'The daily translation limit has been reached.');
      ledger.used += characters;
      try {
        await mkdir(dirname(file), { recursive: true });
        await writeFile(`${file}.tmp`, JSON.stringify(ledger), { mode: 0o600 });
        await rename(`${file}.tmp`, file);
      } catch { throw new ServiceError(503, 'Translation quota could not be reserved.'); }
    });
    queue = task.catch(() => {}); return task;
  };
}

export function createRateLimiter({ maxRequests = 15, maxCharacters = 30_000, now = Date.now } = {}) {
  const clients = new Map();
  return function check(ip, characters) {
    const current = now();
    for (const [key, value] of clients) if (current - value.start >= 60_000) clients.delete(key);
    if (!clients.has(ip) && clients.size >= 10_000) throw new ServiceError(429, 'Translation service is busy.');
    const entry = clients.get(ip) ?? { start: current, requests: 0, characters: 0 };
    if (entry.requests >= maxRequests || entry.characters + characters > maxCharacters) throw new ServiceError(429, 'Please wait before requesting another translation.');
    entry.requests++; entry.characters += characters; clients.set(ip, entry);
  };
}
