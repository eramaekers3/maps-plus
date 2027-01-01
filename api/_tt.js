// Shared TomTom helper. The key lives only on the server (Vercel env var TOMTOM_KEY), so it
// never ships to the phone. The free plan stops at its daily cap (no card on file), so a
// runaway loop can't cost money; it just answers 429 until the next day.

export const TT = 'https://api.tomtom.com';

export function key() {
  const k = process.env.TOMTOM_KEY;
  if (!k) {
    const e = new Error('TomTom key missing. Add TOMTOM_KEY in Vercel → Settings → Environment Variables, then redeploy.');
    e.status = 500;
    throw e;
  }
  return k;
}

export async function tt(path, params = {}, init) {
  const url = new URL(TT + path);
  url.searchParams.set('key', key());
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  // The free plan allows a few requests a second: when it's too many, wait a moment and retry.
  let res;
  let text;
  for (let i = 0; ; i++) {
    res = await fetch(url, init);
    text = await res.text();
    const rushed = res.status === 429 || (res.status === 403 && /qps|per second|rate/i.test(text));
    if (!rushed || i >= 4) break;
    await new Promise((r) => setTimeout(r, 300 * (i + 1) + Math.random() * 400));
  }
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = { raw: text };
  }
  if (!res.ok) {
    const msg =
      (body && body.error && (body.error.description || body.error.message)) ||
      (body && body.detailedError && body.detailedError.message) ||
      (body && body.errorText) ||
      (res.status === 429 ? 'Daily TomTom limit reached. It resets tomorrow.' : `TomTom error ${res.status}`);
    const e = new Error(msg);
    e.status = res.status;
    throw e;
  }
  return body;
}

export function send(res, status, data, cache) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', cache || 'no-store');
  res.status(status).end(JSON.stringify(data));
}

export function fail(res, e) {
  send(res, e.status && e.status < 600 ? e.status : 500, { error: e.message || 'Something went wrong' });
}

export async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString() || '{}');
}

const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
export const okPoint = (p) => p && num(p.lat) !== null && num(p.lon) !== null && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
