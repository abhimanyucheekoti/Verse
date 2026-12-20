import { ServiceError, validateRequest } from './translation.mjs';

async function jsonBody(request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] ?? '') || request.headers['content-encoding'] && request.headers['content-encoding'] !== 'identity') throw new ServiceError(415, 'Send an uncompressed JSON request.');
  let bytes = 0; const chunks = [];
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > 256 * 1024) throw new ServiceError(413, 'Translation request is too large.');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new ServiceError(400, 'Invalid JSON request.'); }
}

export function createHandler({ translate, getLanguages, checkRate, allowedOrigins = [], maxConcurrent = 2, configured = true }) {
  let active = 0;
  return async function handler(request, response) {
    const send = (status, value) => {
      if (response.destroyed || response.writableEnded) return;
      response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...(status === 429 ? { 'Retry-After': '60' } : {}) });
      response.end(JSON.stringify(value));
    };
    const origin = request.headers.origin;
    if (origin && !allowedOrigins.includes(origin)) { send(403, { error: 'Origin is not allowed.' }); return; }
    if (origin) { response.setHeader('Access-Control-Allow-Origin', origin); response.setHeader('Vary', 'Origin'); }
    if (request.method === 'OPTIONS' && ['/v1/translate', '/v1/languages'].includes(request.url)) {
      response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      response.setHeader('Access-Control-Max-Age', '600');
      send(204, undefined); return;
    }
    if (request.method === 'GET' && ['/healthz', '/v1/languages'].includes(request.url)) {
      try {
        if (!configured) throw new ServiceError(503, 'Translation service is unavailable.');
        if (request.url === '/v1/languages') checkRate(request.socket?.remoteAddress ?? 'unknown', 0);
        const languages = getLanguages ? await getLanguages() : [];
        send(200, request.url === '/healthz' ? { ok: true } : { provider: 'libretranslate', languages });
      } catch (error) { send(error instanceof ServiceError ? error.status : 503, { error: 'Translation models are unavailable or still loading.' }); }
      return;
    }
    if (request.url !== '/v1/translate') { send(404, { error: 'Not found.' }); return; }
    if (request.method !== 'POST') { response.setHeader('Allow', 'POST, OPTIONS'); send(405, { error: 'Method not allowed.' }); return; }
    let acquired = false;
    const controller = new AbortController();
    const disconnect = () => { if (!response.writableEnded) controller.abort(); };
    response.on('close', disconnect);
    try {
      if (!configured) throw new ServiceError(503, 'Translation service is not configured.');
      if (Number(request.headers['content-length'] ?? 0) > 256 * 1024) throw new ServiceError(413, 'Translation request is too large.');
      const body = validateRequest(await jsonBody(request));
      checkRate(request.socket?.remoteAddress ?? 'unknown', body.lines.reduce((sum, line) => sum + [...line].length, 0));
      if (active >= maxConcurrent) throw new ServiceError(429, 'Translation service is busy.');
      active++; acquired = true;
      const result = await translate(body, controller.signal);
      send(200, result);
    } catch (error) {
      send(error instanceof ServiceError ? error.status : 500, { error: error instanceof ServiceError ? error.message : 'Translation failed.' });
    } finally { if (acquired) active--; response.removeListener('close', disconnect); }
  };
}
