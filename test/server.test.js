import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

process.env.SECRET = 'test';
const AUTH = 'Basic ' + Buffer.from('user:pä#ss').toString('base64');
const MKV = Buffer.concat([Buffer.from('1a45dfa3', 'hex'), Buffer.alloc(4092)]);
const seen = { round: 1, active: 0, most: 0, queries: [], cdnAuth: undefined };

const item = (n, name, more = {}) => ({ 0: `hash${n}`, 4: '1 GB', 6: name, 10: name, 11: '.mkv', type: 'VIDEO', rawSize: 1e9 + n, runtime: 2880, ts: 1.7e9, xres: 1920, yres: 1080, vcodec: 'HEVC', acodec: 'EAC3', alangs: ['ger', 'eng'], ...more });
const easynews = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.headers.authorization !== AUTH) return res.writeHead(401).end();
  if (url.pathname.startsWith('/dl/')) {
    // In the index, but not in the storage: like Easynews, the first answer is a false "206".
    if (url.pathname.includes('hash6')) {
      seen.lie = (seen.lie ?? 0) + 1;
      return res.writeHead(seen.lie > 1 ? 404 : 206).end(seen.lie > 1 ? '' : MKV);
    }
    if (url.pathname.includes('hiccup')) {
      seen.hiccup = (seen.hiccup ?? 0) + 1;
      return res.writeHead(206).end(seen.hiccup === 1 ? 'HTTP::Response=HASH(0x1)' : MKV);
    }
    if (url.pathname.includes('slow1')) return setTimeout(() => res.writeHead(206).end(MKV), 1000);
    if (url.pathname.includes('hash8')) return res.writeHead(206).end(Buffer.alloc(4096)); // zeros instead of a video
    if (url.pathname.includes('hash7')) return res.writeHead(206).end(); // promises data, sends none
    seen.path = url.pathname;
    // like Easynews: signatures from an earlier search may be refused
    if (url.searchParams.get('sig') !== `fresh|${seen.round}`) return res.writeHead(404).end();
    return res.writeHead(302, { Location: 'https://cdn.example/file.mkv?sig=1' }).end();
  }
  seen.most = Math.max(seen.most, ++seen.active);
  seen.queries.push(url.searchParams.get('gps') ?? url.searchParams.get('fil'));
  await new Promise(r => setTimeout(r, 30));
  seen.active--;
  const signed = i => ({ ...i, sig: `fresh|${seen.round}` });
  res.end(JSON.stringify({ results: 5, numPages: 1, dlFarm: 'auto', dlPort: 443, data: [
    item(1, 'Test.Show.S01E02.German.720p.WEB', { xres: 1280, yres: 720 }), item(2, 'Test.Show.S01E02.#1.100%.2160p.HDR', { xres: 3840, yres: 2160, alangs: ['eng'] }),
    item(3, 'Test.Show.S02E01.1080p'), item(4, 'Test.Show.S01E02.1080p', { passwd: true }), item(5, 'Testfall.S01E02.German.1080p'), item(6, 'Test.Show.S01E02.German.1080p.Gone'), item(7, 'Test.Show.S01E02.German.1080p.Empty'), item(8, 'Test.Show.S01E02.German.1080p.Zeros'),
  ].map(signed) }));
});
await new Promise(r => easynews.listen(0, '127.0.0.1', r));
process.env.EASYNEWS_URL = `http://127.0.0.1:${easynews.address().port}`;
process.env.PREFETCH = 'false';
process.env.CHECK_ROUNDS = '0,50,100,150';

const real = globalThis.fetch;
globalThis.fetch = async (input, options) => {
  const url = new URL(input);
  if (url.hostname === '127.0.0.1') return real(input, options);
  if (url.hostname === 'v3-cinemeta.strem.io') return Response.json({ meta: { name: 'Test Show', releaseInfo: '2020-', runtime: '48 min', videos: [1, 2].map(n => ({ id: `tt1:1:${n}`, season: 1, episode: n })) } });
  if (url.hostname === 'query.wikidata.org') return Response.json({ results: { bindings: [{ t: { value: 'Testfall' }, l: { value: 'de' }, k: { value: 'label' } }] } });
  throw new Error(`unexpected request to ${url.hostname}`);
};

const { createApp } = await import('../src/server.js');
const app = createApp();
await new Promise(r => app.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${app.address().port}`;
const post = (path, body) => real(base + path, { method: 'POST', body: JSON.stringify(body) });
const config = { username: 'user', password: 'pä#ss', languages: ['de', 'en'] };
test.after(() => { app.close(); easynews.close(); });

test('set-up, streams and playback', async () => {
  const { token } = await (await post('/api/config', { config })).json();
  assert.ok(token);
  assert.ok(!Buffer.from(token, 'base64url').toString('latin1').includes('user'), 'login must not be readable in the link');

  const manifest = await (await real(`${base}/${token}/manifest.json`)).json();
  assert.equal(manifest.behaviorHints.configurationRequired, false);

  const res = await real(`${base}/${token}/stream/series/tt1%3A1%3A2.json`);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  const { streams } = await res.json();
  assert.deepEqual(streams.map(s => s.name.split('\n')[1]), ['1080p', '720p', '4K HDR'], 'German first, best resolution first, English after that');
  assert.ok(streams[0].description.includes('⭐ DE 🇩🇪 · ⭐ EN 🇬🇧'), 'audio language flags for AIOStreams');
  assert.ok(streams.every(s => s.behaviorHints.service === 'easynews' && s.behaviorHints.cached === true), 'marked Easynews + cached, or "Exclude uncached" drops all');
  assert.ok(seen.queries.some(q => q.includes('"Testfall"')), 'translated title is part of the search');
  assert.ok(seen.most <= 2, 'Easynews allows two searches at a time');
  assert.ok(!JSON.stringify(streams).includes('ss@') && !JSON.stringify(streams).includes('p%C3%A4'), 'no login in stream addresses');

  const play = await real(streams[2].url, { redirect: 'manual' });
  assert.equal(play.status, 302);
  assert.equal(play.headers.get('location'), 'https://cdn.example/file.mkv?sig=1');
  assert.equal(decodeURIComponent(seen.path), '/dl/auto/443/hash2.mkv/Test.Show.S01E02.#1.100%.2160p.HDR.mkv');

  await new Promise(r => setTimeout(r, 250)); // let the last check round finish
  seen.round = 2;
  const renewed = await real(streams[0].url, { redirect: 'manual' });
  assert.equal(renewed.status, 302, 'an outdated signature is renewed');
  seen.round = 3;
  const old = streams[1].url.replace(/(\/play\/auto\/443)\/[^/]+/, '$1');
  assert.equal((await real(old, { redirect: 'manual' })).status, 302, 'links from older versions still work');

  const before = seen.queries.length;
  await real(`${base}/${token}/stream/series/tt1:1:2.json`);
  assert.equal(seen.queries.length, before, 'second request comes from the cache');
});

test('wrong login, wrong links, hostile input', async () => {
  assert.equal((await post('/api/config', { config: { ...config, password: 'no' } })).status, 401);
  assert.equal((await post('/api/config', { config: {} })).status, 400);
  assert.equal((await real(`${base}/nonsense/manifest.json`)).status, 404);
  const { token } = await (await post('/api/config', { config })).json();
  assert.equal((await real(`${base}/${token}/play/evil.com%2F/443/a.mkv/b.mkv`, { redirect: 'manual' })).status, 400);
  assert.equal((await post('/api/test', { config, id: '../../x' })).status, 400);
  const report = await (await post('/api/test', { config, id: 'tt1:1:2' })).json();
  assert.deepEqual([report.playable.checked, report.playable.working], [3, 3]);
  const html = await (await real(`${base}/${token}/configure`)).text();
  assert.ok(!html.includes('pä#ss'), 'the page never contains the saved password');
});

test('a slow storage does not hold up the list', async () => {
  const { checkFiles, known } = await import('../src/easynews.js');
  const file = { hash: 'slow1', ext: '.mkv', name: 'x', farm: 'auto', port: '443', sig: '', fetched: Date.now() };
  const started = Date.now();
  await checkFiles({ username: 'user', password: 'pä#ss' }, [file], 100);
  assert.ok(Date.now() - started < 400, 'returns when the time is up');
  assert.equal(known(file), undefined);
});

test('a file that disappears is replaced by one in the same language', async () => {
  const { token } = await (await post('/api/config', { config: { ...config, sort: 'size' } })).json();
  await new Promise(r => setTimeout(r, 61)); // other tests are done with their signatures
  seen.round = 1;
  const { streams } = await (await real(`${base}/${token}/stream/series/tt1:1:2.json`)).json();
  const german = streams.filter(s => s.description.includes('⭐ DE 🇩🇪'));
  assert.ok(german.length >= 2);
  const { presenceForTests } = await import('../src/easynews.js');
  presenceForTests.set(german[0].url.match(/(hash\d)\.mkv/)[1], false);
  const play = await real(german[0].url, { redirect: 'manual' });
  assert.equal(play.status, 302);
  assert.ok(seen.path.includes(german[1].url.match(/(hash\d)\.mkv/)[1]), 'the other German file is played');
});

test('a hiccup does not hide a good file for long', async () => {
  const { checkFiles, known } = await import('../src/easynews.js');
  const file = { hash: 'hiccup', ext: '.mkv', name: 'x', farm: 'auto', port: '443', sig: '', fetched: Date.now() };
  await checkFiles({ username: 'user', password: 'pä#ss' }, [file], 1000);
  assert.equal(known(file), false);
  await new Promise(r => setTimeout(r, 500));
  assert.equal(known(file), true);
});
