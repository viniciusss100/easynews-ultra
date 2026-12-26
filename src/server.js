import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DEFAULTS, normalizeConfig, openConfig, sealConfig, secret, StorageError } from './config.js';
import { AuthError, isThere, reason, resolve, verify } from './easynews.js';
import { NotFound } from './meta.js';
import { findFiles, replacements, toStream } from './streams.js';
import { page } from './page.js';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const PREFETCH = process.env.PREFETCH !== 'false';

const manifest = configured => ({
  id: 'community.easynews-ultra',
  version,
  name: 'Easynews Ultra',
  description: 'Films and series from your Easynews account. Reads up to 1000 results per search, knows translated titles and shows only what really matches.',
  resources: [{ name: 'stream', types: ['movie', 'series', 'anime'], idPrefixes: ['tt', 'tmdb:', 'kitsu:'] }],
  types: ['movie', 'series', 'anime'],
  catalogs: [],
  behaviorHints: { configurable: true, configurationRequired: !configured },
});

const TEXT = {
  en: { login: 'Easynews login failed. Please set up the add-on again.', down: 'Easynews did not answer. Please try again.' },
  de: { login: 'Easynews-Anmeldung fehlgeschlagen. Bitte das Add-on neu einrichten.', down: 'Easynews hat nicht geantwortet. Bitte noch einmal versuchen.' },
};
const notice = (config, base, kind) => ({
  streams: [{ name: 'Easynews Ultra\n⚠️', description: TEXT[config.ui][kind], externalUrl: `${base}/configure` }],
  cacheMaxAge: 0,
});

function send(res, status, body, headers = {}) {
  const json = typeof body === 'object';
  res.writeHead(status, {
    'Content-Type': json ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    ...headers,
  });
  res.end(json ? JSON.stringify(body) : body);
}

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };

function origin(req) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/+$/, '');
  const first = h => String(req.headers[h] ?? '').split(',')[0].trim();
  const host = first('x-forwarded-host') || req.headers.host || 'localhost';
  return `${first('x-forwarded-proto') === 'https' ? 'https' : 'http'}://${host.replace(/[^\w.:[\]-]/g, '')}`;
}

async function readBody(req) {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 20_000) throw Object.assign(new Error('Too large'), { status: 413 });
  }
  try {
    return JSON.parse(text);
  } catch {
    throw Object.assign(new Error('Invalid JSON'), { status: 400 });
  }
}

/** Login checks are limited per address, so nobody can try out passwords here. */
const attempts = new Map();
function allowed(req) {
  const ip = String(process.env.TRUST_PROXY === 'true' ? req.headers['x-forwarded-for'] ?? '' : '').split(',').pop().trim() || req.socket.remoteAddress;
  const now = Date.now();
  if (attempts.size > 5000) attempts.clear();
  const recent = (attempts.get(ip) ?? []).filter(t => now - t < 60_000);
  recent.push(now);
  attempts.set(ip, recent);
  return recent.length <= 15;
}

async function streams(config, type, id, base) {
  const kind = type === 'movie' ? 'movie' : 'series';
  const report = {};
  const { want, files } = await findFiles(config, kind, id, report);
  if (PREFETCH && want.next && files.length) {
    // Usually the next episode follows, so its search can be ready by then.
    setTimeout(() => findFiles(config, kind, want.next).catch(() => {}), 8000).unref();
  }
  return { streams: files.map(f => toStream(f, base, config.languages, want)), cacheMaxAge: files.length && !report.unchecked && !report.incomplete ? 3600 : 60, staleRevalidate: 86_400 };
}

/** The address for the player. Files that are gone are replaced by the next best one in the same language. */
async function playable(config, target) {
  const { file, others } = replacements(target.file.replace(/\.[^.]+$/, ''), config.languages);
  const candidates = [file, ...others.slice(0, 3)].filter(Boolean);
  for (const f of candidates) {
    if (!(await isThere(config, f))) continue;
    try {
      const { url, how } = await resolve(config, { farm: f.farm, port: f.port, sig: f.sig, file: f.hash + f.ext, name: f.name + f.ext });
      console.log(f === file ? `play: ${how}` : `play: replaced ${file.name.slice(0, 60)} by ${f.name.slice(0, 60)}`);
      return url;
    } catch (error) {
      if (error instanceof AuthError) throw error;
    }
  }
  // Not from a list this server remembers, for example after a restart.
  if (file) throw new Error(`gone, no replacement: ${file.name.slice(0, 80)}`);
  const { url, how } = await resolve(config, target);
  console.log(`play: ${how} (unlisted)`);
  return url;
}

async function api(req, res, path) {
  if (req.method !== 'POST') return send(res, 405, { error: 'method' });
  if (!allowed(req)) return send(res, 429, { error: 'limit' });
  const body = await readBody(req);
  const saved = body.token ? openConfig(body.token) : null;
  const config = normalizeConfig(body.config);
  if (!config.password && saved && saved.username === config.username) config.password = saved.password;
  if (!config.username || !config.password) return send(res, 400, { error: 'missing' });
  if (path === '/api/config') {
    await verify(config);
    return send(res, 200, { token: sealConfig(config) });
  }
  if (path === '/api/test') {
    const id = String(body.id ?? '');
    if (!/^(?:tt\d+|tmdb:\d+|kitsu:\d+)(?::\d+){0,2}$/.test(id)) return send(res, 400, { error: 'id' });
    const report = {};
    const type = id.split(':').length > (id.startsWith('tt') ? 1 : 2) ? 'series' : 'movie';
    const { want, files } = await findFiles(config, type, id, report);
    // Ask Easynews for the first byte of some files, so broken links show up here.
    const sample = files.slice(0, 10);
    const checks = await Promise.all(sample.map(f => resolve(config, { farm: f.farm, port: f.port, sig: f.sig, file: f.hash + f.ext, name: f.name + f.ext }).then(r => r.how, e => e.message)));
    report.playable = { checked: sample.length, working: checks.filter(c => c === 'ok' || c === 'renewed').length, results: checks };
    return send(res, 200, { ...report, files: files.slice(0, 40).map(f => { const s = toStream(f, '', config.languages, want); return { name: s.name, description: s.description }; }) });
  }
  return send(res, 404, { error: 'not found' });
}

async function route(req, res) {
  const url = new URL(req.url, 'http://x');
  const parts = url.pathname.split('/').filter(Boolean);
  const base = origin(req);

  if (url.pathname === '/health') return send(res, 200, { ok: true, version });
  if (parts[0] === 'api') return api(req, res, url.pathname);
  if (req.method === 'OPTIONS') return send(res, 204, '', CORS);
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');

  const config = parts.length > 1 || (parts[0] && !['configure', 'manifest.json'].includes(parts[0])) ? openConfig(parts[0]) : null;
  if (!parts.length || parts.at(-1) === 'configure') {
    const { password, ...visible } = config ?? DEFAULTS;
    const html = page({ config: visible, token: config ? parts[0] : '', version });
    return send(res, 200, html.body, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': `default-src 'none'; connect-src 'self'; img-src data:; style-src 'nonce-${html.nonce}'; script-src 'nonce-${html.nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    });
  }
  if (url.pathname === '/manifest.json') return send(res, 200, manifest(false), CORS);
  if (!config) return send(res, 404, 'Unknown or outdated configuration. Please set up the add-on again.', CORS);

  const own = `${base}/${parts[0]}`;
  if (parts[1] === 'manifest.json') return send(res, 200, manifest(true), CORS);

  if (parts[1] === 'stream' && parts.length >= 4) {
    const id = decodeURIComponent(parts[3]).replace(/\.json$/, '');
    try {
      const body = await streams(config, parts[2], id, own);
      return send(res, 200, body, { ...CORS, 'Cache-Control': `private, max-age=${body.cacheMaxAge}` });
    } catch (error) {
      if (error instanceof NotFound) return send(res, 200, { streams: [] }, CORS);
      console.error(`stream ${id}: ${error.message}`);
      return send(res, 200, notice(config, own, error instanceof AuthError ? 'login' : 'down'), CORS);
    }
  }

  if (parts[1] === 'play' && (parts.length === 7 || parts.length === 6)) {
    const values = parts.slice(2).map(decodeURIComponent);
    if (values.length === 4) values.splice(2, 0, '-'); // links from version 1.0 and 1.1
    const [farm, port, sig, file, name] = values;
    if (!/^[a-z0-9-]{1,20}$/i.test(farm) || !/^\d{1,5}$/.test(port) || !/^[a-z0-9]+\.[a-z0-9]{2,5}$/i.test(file) || sig.length > 2000) return send(res, 400, 'Bad address', CORS);
    try {
      const target = await playable(config, { farm, port, file, name, sig: sig === '-' ? '' : sig });
      return send(res, 302, '', { ...CORS, Location: target, 'Cache-Control': 'no-store' });
    } catch (error) {
      console.error(`play: ${error.message}`);
      return send(res, error instanceof AuthError ? 401 : 502, 'Easynews could not deliver this file', CORS);
    }
  }
  return send(res, 404, 'Not found', CORS);
}

export function createApp() {
  return createServer((req, res) => {
    route(req, res).catch(error => {
      if (error instanceof StorageError && !res.headersSent) {
        console.error(error.message);
        return send(res, 500, { error: 'storage' });
      }
      const status = error instanceof AuthError ? 401 : error instanceof NotFound ? 404 : error.status ?? (error instanceof URIError ? 400 : 502);
      const detail = status === 502 ? reason(error) : '';
      if (status === 502) console.error(`${error.message}${detail ? ` (${detail})` : ''}`);
      if (!res.headersSent) send(res, status, { error: status === 401 ? 'login' : status === 404 ? 'not found' : status === 502 ? 'down' : 'request', ...(detail && { detail }) });
      else res.end();
    });
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 7000;
  try {
    secret();
  } catch (error) {
    console.error(error.message); // shown at the start, not only when somebody creates a link
  }
  createApp().listen(port, () => console.log(`Easynews Ultra ${version}: http://localhost:${port}/configure`));
}
