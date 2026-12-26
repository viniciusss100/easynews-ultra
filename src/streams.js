import { Cache } from './cache.js';
import { PAGE_SIZE, checkFiles, known, search } from './easynews.js';
import { lookup } from './meta.js';
import { episodeTag, matchFile } from './match.js';
import { ptEvidence } from './ptaudio.js';

const pad = n => String(n).padStart(2, '0');

/** Easynews treats | as OR and quotes as a phrase; other operators must go. */
const phrase = title => `"${title.replace(/['’`´]s\b/gi, 's').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()}"`;

function anyOf(terms) {
  const list = [...new Set(terms)];
  return list.length > 1 ? `(${list.join(' | ')})` : list[0];
}

const MAX_TITLES = 8;

/**
 * "Harry Potter 1 Der Stein der Weisen" does not contain the phrase "Harry Potter und der
 * Stein der Weisen". So titles with a joint are also searched by their main words, in any order.
 */
function looseQueries(want) {
  const small = /^(?:the|a|an|of|der|die|das|des|dem|den|ein|eine|und|and|et|y|e|von|im|in|le|la|les|el|il)$/i;
  const joint = /(?:\s(?:und|and|et|y|e|&)\s|:|\s[–—-]\s)/i;
  return (want.localTitles ?? []).filter(t => joint.test(t)).slice(0, 2)
    .map(t => phrase(t).slice(1, -1).split(' ').filter(w => !small.test(w)))
    .filter(w => w.length >= 3)
    .map(w => ({ text: w.join(' '), field: 'fil' }));
}

/** Returns [{ text, field }]. `field` is gps (everything) or fil (file names only). */
export function buildQueries(want) {
  const names = [];
  for (const title of want.titles) {
    const forms = title.includes('&') ? [title.replace(/&/g, ' '), title.replace(/&/g, 'and')] : [title];
    for (const f of forms) if (phrase(f).length > 3) names.push(phrase(f));
  }
  // "Die Matrix" adds nothing when "Matrix" is searched as well.
  const inner = names.map(n => n.slice(1, -1).toLowerCase());
  const needed = names.filter((_, i) => !inner.some((other, j) => j !== i && other !== inner[i] && ` ${inner[i]} `.includes(` ${other} `)));
  const titles = anyOf(needed.slice(0, MAX_TITLES));
  if (want.type === 'movie') {
    // Without a year the poster name would match too ("John_Matrix"), so only file names count.
    return [...(want.year ? [{ text: `${titles} ${want.year}`, field: 'gps' }] : []), { text: titles, field: 'fil' }, ...looseQueries(want)];
  }
  // Only single words work inside a second OR group; phrases make Easynews ignore the group.
  const { season: s, episode: e, absolute } = want;
  const other = [`${s}x${pad(e)}`];
  if (s === 1) other.push(`E${pad(e)}`); // old series are often posted without a season
  if (want.anime) for (const n of [absolute, s === 1 ? e : undefined]) if (n) other.push(pad(n));
  // Miniseries are often posted as "Merlin.Episode.1.1998" or "Merlin.1998.Part.1".
  const miniseries = s === 1 && want.onlySeason && want.year && want.endYear === want.year
    ? [{ text: `${titles} ${want.year} (Episode | Part | Teil | Folge)`, field: 'gps' }] : [];
  return [{ text: `${titles} S${pad(s)}E${pad(e)}`, field: 'gps' }, { text: `${titles} ${anyOf(other)}`, field: 'gps' }, ...miniseries];
}

/** Reads on only while the end of a page still brings usable files. */
async function searchDeep(creds, { text, field }, want, maxPages) {
  const files = [];
  let first;
  for (let page = 1; page <= maxPages; page++) {
    const result = await search(creds, text, { page, field });
    first ??= result;
    files.push(...result.items.map(i => ({ ...i, fetched: result.fetched })));
    const tail = result.items.slice(-Math.ceil(PAGE_SIZE / 5));
    if (page >= result.pages || !tail.some(f => matchFile(f, want).ok)) break;
  }
  return { files, total: first.total, farm: first.farm, port: first.port };
}

export function resolution({ width, height, name }) {
  if (width || height) {
    if (width >= 2800 || height >= 1700) return '2160p';
    if (width >= 1700 || height >= 900) return '1080p';
    if (width >= 1100 || height >= 650) return '720p';
    if (height >= 540) return '576p';
    return '480p';
  }
  const m = /\b(2160|1080|720|576|480)[pi]\b/i.exec(name);
  return m ? `${m[1]}p` : /\b(?:4k|uhd)\b/i.test(name) ? '2160p' : '480p';
}

const LANG = {
  de: ['ger', 'deu', 'de'], en: ['eng', 'en'], fr: ['fre', 'fra', 'fr'], es: ['spa', 'es'], it: ['ita', 'it'],
  nl: ['dut', 'nld', 'nl'], pt: ['por', 'pt'], pl: ['pol', 'pl'], ru: ['rus', 'ru'], ja: ['jpn', 'ja'], ko: ['kor', 'ko'],
  zh: ['chi', 'zho', 'zh'], sv: ['swe', 'sv'], da: ['dan', 'da'], no: ['nor', 'nob', 'no'], fi: ['fin', 'fi'],
  tr: ['tur', 'tr'], cs: ['cze', 'ces', 'cs'], hu: ['hun', 'hu'], ar: ['ara', 'ar'], hi: ['hin', 'hi'], uk: ['ukr', 'uk'], el: ['gre', 'ell', 'el'], ro: ['rum', 'ron', 'ro'], he: ['heb', 'he'], th: ['tha', 'th'],
};
const TO2 = new Map(Object.entries(LANG).flatMap(([two, all]) => all.map(c => [c, two])));
const two = codes => [...new Set(codes.map(c => TO2.get(c) ?? c).filter(c => c && c !== 'und'))];

const NAME_LANG = [
  ['de', /\b(?:german|deutsch)\b/i], ['fr', /\b(?:french|truefrench|vff|vfq|vfi|vf2)\b/i],
  ['es', /\b(?:spanish|castellano)\b/i], ['it', /\b(?:italian|ita)\b/i], ['nl', /\b(?:dutch)\b/i], ['ru', /\b(?:russian|rus)\b/i],
];
/**
 * Tracks are often labelled wrong or not at all, so the release name adds to
 * them. Portuguese is stricter (BackupAio rules, see ptaudio.js): known
 * audio tracks are measured from the file and stay authoritative, so the
 * name only proves Portuguese audio when no track is labelled. A loose
 * PT-BR marker, bare Dual/Multi or a Brazilian group alone never counts,
 * and declared subtitles are subtitles, not dubbed audio.
 */
export function languagesOf(file, label) {
  const audio = two(file.audio);
  for (const [code, re] of NAME_LANG) if (!audio.includes(code) && re.test(label.replace(/_/g, ' '))) audio.push(code);
  const tracksKnown = audio.some(c => c !== 'mul');
  if (!tracksKnown && !audio.includes('pt') && ptEvidence(label) === 'audio') audio.push('pt');
  return audio;
}

/** Portuguese subtitles declared in the name, when no subtitle track is labelled. */
export function subtitlesOf(file, label) {
  const subs = two(file.subs);
  if (!subs.length && ptEvidence(label) === 'legenda') subs.push('pt');
  return subs;
}

export function details(label, file) {
  const t = label.replace(/[._]/g, ' ');
  const source = /\bremux\b/i.test(t) || /bdremux/i.test(t) ? 'REMUX'
    : /\b(?:blu-?ray|bdrip|brrip|bd)\b/i.test(t) ? 'BluRay'
    : /\bweb-?dl\b/i.test(t) ? 'WEB-DL' : /\bweb-?rip\b/i.test(t) ? 'WEBRip' : /\bweb\b/i.test(t) ? 'WEB'
    : /\bhdtv\b/i.test(t) ? 'HDTV' : /\bdvd(?:rip|r|5|9)?\b/i.test(t) ? 'DVD'
    : /\b(?:cam|telesync|hdcam|hdts)\b/i.test(t) ? 'CAM' : '';
  const hdr = [/\b(?:dv|dovi|dolby ?vision)\b/i.test(t) && 'DV', /\bhdr10(?:\+|plus)/i.test(t) ? 'HDR10+' : /\bhdr(?:10)?\b/i.test(t) && 'HDR'].filter(Boolean).join('/');
  const v = file.vcodec;
  const video = /HEVC|H265|HVC/.test(v) ? 'HEVC' : /AV1|AV01/.test(v) ? 'AV1' : /264|AVC/.test(v) ? 'H.264' : v && v !== 'UNKNOWN' ? v : '';
  const a = file.acodec;
  let audio = { DCA: 'DTS', EAC3: 'DD+', AC3: 'DD', MPG123: 'MP3', UNKNOWN: '' }[a] ?? a;
  if (/\batmos\b/i.test(t)) audio += ' Atmos';
  return { source, hdr, video, audio: audio.trim() };
}

const gb = bytes => (bytes >= 1e9 ? `${(bytes / 1073741824).toFixed(1)} GB` : `${Math.round(bytes / 1048576)} MB`);
const clock = s => (s >= 3600 ? `${Math.floor(s / 3600)}h${pad(Math.floor((s % 3600) / 60))}` : `${Math.round(s / 60)} min`);
const age = ts => {
  const days = Math.max(0, Math.floor((Date.now() / 1000 - ts) / 86400));
  return days > 730 ? `${Math.floor(days / 365)}y` : `${days}d`;
};
const RES = ['2160p', '1080p', '720p', '576p', '480p'];

/**
 * The chosen languages always come first, in the chosen order. Then files without
 * language information, then all other languages. `sort` orders within each block.
 */
function compare(config) {
  const lang = f => {
    const ranks = f.languages.map(l => config.languages.indexOf(l)).filter(i => i >= 0);
    return ranks.length ? Math.min(...ranks) : f.languages.length ? 99 : 50;
  };
  const by = {
    language: (a, b) => lang(a) - lang(b),
    quality: (a, b) => RES.indexOf(a.res) - RES.indexOf(b.res),
    size: (a, b) => b.size - a.size,
    date: (a, b) => b.posted - a.posted,
  };
  const order = { quality: ['quality', 'size'], size: ['size'], date: ['date', 'quality'] }[config.sort];
  const steps = ['language', ...order].map(k => by[k]);
  return (a, b) => {
    for (const step of steps) {
      const d = step(a, b);
      if (d) return d;
    }
    return 0;
  };
}

// AIOStreams reads audio languages from country flags in the description, not from
// codes like "DE". Flags are for audio only: a subtitle flag would make an English
// file with German subtitles count as German.
const FLAG = {
  de: '🇩🇪', en: '🇬🇧', fr: '🇫🇷', es: '🇪🇸', it: '🇮🇹', nl: '🇳🇱', pt: '🇧🇷', pl: '🇵🇱',
  ru: '🇷🇺', ja: '🇯🇵', ko: '🇰🇷', zh: '🇨🇳', sv: '🇸🇪', da: '🇩🇰', no: '🇳🇴', fi: '🇫🇮',
  tr: '🇹🇷', cs: '🇨🇿', hu: '🇭🇺', ar: '🇸🇦', hi: '🇮🇳', uk: '🇺🇦', el: '🇬🇷', ro: '🇷🇴',
  he: '🇮🇱', th: '🇹🇭',
};

/** "⭐ DE 🇩🇪 · ⭐ EN 🇬🇧 · RU 🇷🇺": chosen languages first and marked. */
function languageLine(found, chosen) {
  const label = l => `${l.toUpperCase()}${FLAG[l] ? ` ${FLAG[l]}` : ''}`;
  const mine = chosen.filter(l => found.includes(l)).map(l => `⭐ ${label(l)}`);
  return [...mine, ...found.filter(l => !chosen.includes(l)).map(label)].join(' · ');
}

/**
 * AIOStreams parses resolution and year from filename/folderName only. When the name
 * lacks them but Easynews/the match knows them, folderName carries the missing facts:
 * the real resolution (only when width/height are known, never the 480p guess) and,
 * for a movie, the requested year when the running time fits like in match.js.
 */
function folderName(file, filename, want) {
  const base = filename.replace(/\.[^.]+$/, '');
  const extra = [];
  if ((file.width || file.height) && !/\b(?:2160|1080|720|576|480)[pi]\b|\b(?:4k|uhd)\b/i.test(base)) extra.push(file.res);
  const runtimeFits = want?.seconds && file.seconds
    ? Math.abs(file.seconds - want.seconds) <= Math.max(want.seconds * 0.12, 420) : false;
  if (want?.type === 'movie' && want.year && runtimeFits && !/\b(?:19|20)\d{2}\b/.test(base)) extra.push(want.year);
  return extra.length ? `${base} ${extra.join(' ')}` : undefined;
}

/** Same name and same size: a repost of the identical file. */
function unique(files) {
  const seen = new Set();
  return files.filter(f => {
    const keys = [f.hash, `${f.label.toLowerCase()}|${f.size}`];
    if (keys.some(k => seen.has(k))) return false;
    keys.forEach(k => seen.add(k));
    return true;
  });
}

/** Which list a file was shown in, to find a replacement when it turns out to be gone. */
const lists = new Cache({ max: 20_000, ttl: 24 * 3_600_000 });
const bestLanguage = (file, chosen) => chosen.find(l => file.languages.includes(l));

/** The next best file of the same film or episode in the same language. */
export function replacements(hash, chosen) {
  const list = lists.get(hash) ?? [];
  const at = list.findIndex(f => f.hash === hash);
  if (at < 0) return { file: undefined, others: [] };
  const language = bestLanguage(list[at], chosen);
  const same = list.filter((f, i) => i !== at && known(f) !== false && bestLanguage(f, chosen) === language);
  // Same resolution first, then the order of the list; files already known to work before others.
  const score = f => (f.res === list[at].res ? 0 : 1) + (known(f) ? 0 : 2);
  return { file: list[at], others: language ? same.sort((a, b) => score(a) - score(b)) : [] };
}

/** Search, match, filter and sort. `report` receives numbers for the test page. */
export async function findFiles(config, type, id, report = {}) {
  const started = Date.now();
  const want = await lookup(type, id, config.languages);
  report.title = want.name;
  report.incomplete = want.incomplete;
  report.titles = want.titles.slice(0, MAX_TITLES);
  report.metaMs = Date.now() - started;

  const queries = buildQueries(want);
  const pages = Number(process.env.MAX_PAGES) || 3;
  const settled = await Promise.allSettled(queries.map((q, i) => searchDeep(config, q, want, i ? 1 : pages)));
  const good = settled.filter(s => s.status === 'fulfilled').map(s => s.value);
  if (!good.length) throw settled[0].reason;
  report.queries = queries.map((q, i) => ({ query: q.text, total: settled[i].value?.total ?? null, error: settled[i].reason?.message }));
  report.searchMs = Date.now() - started - report.metaMs;

  const rejected = {};
  const read = new Set();
  const matched = [];
  for (const { files, farm, port } of good) {
    for (const file of files) {
      if (read.has(file.hash)) continue;
      read.add(file.hash);
      const m = matchFile(file, want);
      if (!m.ok) {
        rejected[m.why] = (rejected[m.why] ?? 0) + 1;
        continue;
      }
      const label = `${m.label} ${file.name}`;
      matched.push({ ...file, farm, port, label: m.label, via: m.via, res: resolution(file), languages: languagesOf(file, label), subs: subtitlesOf(file, label) });
    }
  }
  const all = unique(matched);
  const wanted = all.filter(f => {
    if (!config.qualities.includes(f.res)) return false;
    if (config.maxSizeGB && f.size > config.maxSizeGB * 1073741824) return false;
    return !(config.languageOnly && f.languages.length && !f.languages.some(l => config.languages.includes(l)));
  }).sort(compare(config));

  const checkStarted = Date.now();
  // AIOStreams aborts add-ons after 7 s by default, so do not spend most of it checking.
  const budget = Number(process.env.CHECK_MS ?? 2000);
  if (budget > 0) await checkFiles(config, wanted, budget);
  report.checkMs = Date.now() - checkStarted;
  const gone = wanted.filter(f => known(f) === false);
  if (gone.length) rejected.gone = gone.length;

  const count = {};
  const shown = wanted.filter(f => known(f) !== false).filter(f => {
    count[f.res] = (count[f.res] ?? 0) + 1;
    return !config.perQuality || count[f.res] <= config.perQuality;
  });
  for (const f of shown) lists.set(f.hash, shown);
  report.unchecked = wanted.filter(f => known(f) === undefined).length;
  Object.assign(report, { read: read.size, matched: all.length, shown: shown.length, rejected, perQuality: count, totalMs: Date.now() - started });
  const summary = {};
  for (const f of shown) {
    const l = bestLanguage(f, config.languages) ?? (f.languages.length ? 'other' : '?');
    (summary[l] ??= {})[f.res] = (summary[l][f.res] ?? 0) + 1;
  }
  console.log(`${id} "${want.name}": ${read.size} read, ${all.length} matching, ${gone.length} gone, ${report.unchecked} unchecked, ${shown.length} shown, search ${report.searchMs} ms, check ${report.checkMs} ms, ${JSON.stringify(summary)}`);
  return { want, files: shown };
}

export function toStream(file, base, chosen = [], want) {
  const d = details(`${file.label} ${file.name}`, file);
  const line = (...parts) => parts.filter(Boolean).join(' · ');
  const mbit = file.seconds ? `${((file.size * 8) / file.seconds / 1e6).toFixed(1)} Mbit/s` : '';
  const subs = two(file.subs).map(l => l.toUpperCase());
  const path = [file.farm, file.port, file.sig || '-', file.hash + file.ext, file.name + file.ext].map(encodeURIComponent).join('/');
  const filename = (file.via === 'subject' ? file.label : file.name) + file.ext;
  return {
    name: `Easynews Ultra\n${file.res === '2160p' ? '4K' : file.res}${d.hdr ? ` ${d.hdr}` : ''}`,
    description: [
      `📄 ${filename}`,
      line(d.source, d.video, d.audio) && `🎬 ${line(d.source, d.video, d.audio)}`,
      `🌐 ${languageLine(file.languages, chosen) || '?'}${subs.length ? ` · 💬 ${subs.slice(0, 6).join(' ')}${subs.length > 6 ? ` +${subs.length - 6}` : ''}` : ''}`,
      `📦 ${line(gb(file.size), mbit, file.seconds && `⏱ ${clock(file.seconds)}`, file.posted && `📅 ${age(file.posted)}`)}`,
    ].filter(Boolean).join('\n'),
    url: `${base}/play/${path}`,
    behaviorHints: {
      notWebReady: true,
      // Easynews files play instantly. Without this AIOStreams marks them uncached
      // and "Exclude uncached" removes every stream.
      service: 'easynews',
      cached: true,
      filename,
      folderName: folderName(file, filename, want),
      videoSize: file.size || undefined,
      bingeGroup: ['easynews-ultra', file.res, d.source, d.video, file.languages[0]].filter(Boolean).join('|'),
    },
  };
}
export { episodeTag };
