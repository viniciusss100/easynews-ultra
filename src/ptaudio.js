/**
 * Portuguese audio evidence in a release name, adapted from the BackupAio
 * patterns ("PT Audio declarado", "PT Legenda declarada", "PT Marcador sem
 * trilha" and the [Dub] filter), as already ported to prowjack-br.
 *
 * A loose marker (PT-BR, Portuguese) never proves dubbed audio; it is only
 * a hint. Audio is proven by an audio context (AUDIO PT-BR, DUBLADO), a
 * language-code list containing PT (pt-BR.ENG, EN+PT), a Brazilian group
 * after DUAL-/MULTI- (DUAL-BiOMA), or a structured {Tags:...;A=...;S=...}
 * block with Portuguese in A=. Negations (NAO/SEM DUBLADO) and declared
 * subtitles ([LEG], PT-BR.Legendado, Portuguese.Subtitles) veto dubbed
 * unless strong audio evidence is present; Portuguese only in S= is
 * subtitles, never audio. A Brazilian group on its own, and bare
 * Dual/Multi, prove nothing.
 *
 * This only fills in when Easynews does not label the audio tracks. Known
 * track languages are measured from the file and stay authoritative over
 * the name (see languagesOf in streams.js).
 */

// Brazilian groups that use the "DUAL-<group>"/"MULTI-<group>" convention
// (BackupAio/prowjack-br list, minus "hdr": after Multi it is the video
// format, as in MULTi.HDR.DV, not a group).
const BR_GROUPS = [
  '100real', '3lton', '7sprite7', 'aconduta', 'adamantium', 'alfahd', 'amantedoharpia', 'andrehsa',
  'anitsu', 'anonimo', 'anonymous07', 'asm', 'asy', 'azx', 'bad', 'bdc',
  'big', 'bioma', 'bludv', 'bnd', 'brhd', 'brremux', 'brt', 'bs',
  'btm', 'byjames', 'byoutou', 'c', 'c0ral', 'c76', 'cbr', 'chronod',
  'comando', 'cory', 'ct', 'cypher', 'cza', 'dalmaciojr', 'dks', 'dm',
  'domlara', 'dsb', 'eck', 'eduvaldxd', 'elm4g0', 'emmid', 'eri', 'estagiario',
  'extr3muss', 'fabr', 'fantasma223', 'ff', 'fido', 'filehd', 'fly', 'foxx',
  'franceira', 'franzopl', 'freddiegellar', 'freedomhd', 'frncr', 'fusion', 'g4ris', 'gjumandi',
  'gmn', 'gong', 'got', 'gris', 'gueira', 'inss', 'izards',
  'jk', 'jkr', 'joekerr', 'jus', 'kallango', 'kld', 'kldr', 'lapumia',
  'lcd', 'levaculik', 'lmb', 'ltda', 'luanharper', 'lucano22', 'lukas', 'madruga',
  'master', 'mdg', 'mdl', 'mico', 'micoleaodublado', 'mlh', 'n3g4n', 'netope',
  'nex', 'ninasat', 'nogroup', 'nous3r', 'ntz', 'olympus', 'oscarniemeyer', 'pd',
  'pf', 'pia', 'piratadigital', 'plushd', 'potatin', 'princeputt20', 'professorx', 'rarbr',
  'riper', 'rk', 'rlee', 'rmb', 'ro455', 'rptk', 'sacerdoti', 'sf',
  'sh4down', 'shaka', 'shelby', 'sherlock', 'sigla', 'siz3d', 'spaghettimancer', 'tars',
  'tdf', 'thecs', 'thr', 'tijuco', 'titans', 'tontom', 'toonshub', 'tossato',
  'treecher', 'troidex', 'tupac', 'unknown96', 'upd', 'varyg', 'vnlls', 'wastake',
  'witchhunter', 'wolverdon', 'wtv', 'wyrm', 'xar', 'xiquexique', 'xprince00', 'yatogam1',
  'zmg', 'znm', 'marotinhos',
];
const LONG_GROUPS = BR_GROUPS.filter(g => g.length >= 3);
const SHORT_GROUPS = BR_GROUPS.filter(g => g.length < 3);
// ben-the-men has separators inside, so it is not in the plain list.
const GROUP_ALT = `(?:${LONG_GROUPS.join('|')}|ben[\\s._-]?the[\\s._-]?(?:man|men))`;
const DUAL_MULTI_GROUP = new RegExp(
  `(?<![a-z0-9])(?:dual|multi)[\\s._-]?(?:www[\\s._-]?)?${GROUP_ALT}(?![a-z0-9])`, 'i');
const DUAL_MULTI_SHORT_GROUP = new RegExp(
  `(?<![a-z0-9])(?:(?:dual|multi)[-._](?:${SHORT_GROUPS.join('|')})(?![a-z0-9])` +
  `|(?:dual|multi)\\s+(?:${SHORT_GROUPS.join('|')})(?=\\s*(?:\\.(?:mkv|mp4|avi)|\\[|\\(|$)))`, 'i');

// Explicit negation of dubbed audio: NAO/SEM DUBLADO never counts.
const NEGATED = /\b(?:nao|sem)[-_. ]+(?:dublad[oa]s?|dublagem)\b|\b(?:nao|sem)[-_. ]+(?:brasil|br)[-_. ]+(?:dub|dublad[oa]s?)\b/i;

// Audio context with Portuguese, in both directions, plus BRASIL/BR.DUB,
// [audio-[EN+PT]], [Latino-Ingles-Portugues] brackets and hdlatino.
const PT_AUDIO =
  /\b(?:(?:audio|dublado|dublada|dubbed|dub|dual(?:[-_. ]audio)?)[-_. ]+(?:pt[-_. ]?(?:br|pt)|por[-_. ](?:br|pt)|portuguese(?:[-_. ](?:brazil(?:ian)?|portugal))?|portugues|brazilian[-_. ]portuguese|pt|por)|(?:pt[-_. ]?(?:br|pt)|por[-_. ](?:br|pt)|portuguese(?:[-_. ](?:brazil(?:ian)?|portugal))?|portugues|brazilian[-_. ]portuguese|pt|por)[-_. ]+(?:audio|dublado|dublada|dubbed|dub|dual(?:[-_. ]audio)?)|brazilian[-_. ]+dual[-_. ]+audio|(?:brasil|br)[-_. ]+(?:dub|dublad[oa]|audio)|(?:dub|dublad[oa])[-_. ]+(?:brasil|br))\b|\[audio[-_. ]?\[?[^\]\r\n]*\b(?:pt[-_. ]?(?:br|pt)|por[-_. ](?:br|pt)|portuguese|portugues|pt|por)\b[^\]\r\n]*\]|\[(?![^\]]*\b(?:subs?|subtitles?|legendas?)\b)[^\]]*(?:latino|ingles|english|espanol|castellano)[^\]]*(?:portugues|portuguese)[^\]]*\]|\[(?![^\]]*\b(?:subs?|subtitles?|legendas?)\b)[^\]]*(?:portugues|portuguese)[^\]]*(?:latino|ingles|english|espanol|castellano)[^\]]*\]|\bhdlatino\b[^\r\n]*(?:portugues|portuguese)|\b(?:portugues|portuguese)\b[^\r\n]*\bhdlatino\b/i;

// Language-code list containing PT (pt-BR.ENG, POR.ENG, EN+PT), vetoing
// subtitle lists (SUBS.pt-BR.ENG, pt-BR.ENG.SUB).
const PT_CODE_LIST =
  /(?<!\b(?:subs?|subtitles?|legendas?|legendado|legendada)[-_.+ \[\]]*)\b(?:(?:pt[-_. ]?(?:br|pt)|por(?:[-_. ]?(?:br|pt))?|pt)[-_.+ ](?:eng|en|spa|esp|lat|ita|fra|fre|deu|ger|jpn|kor|chi|zho|rus|ara|hin|nld|dut|pol|tur|dan|swe|nor|fin|ces|hun|ron|ukr|ell|heb|vie|tha|ind|msa)|(?:eng|en|spa|esp|lat|ita|fra|fre|deu|ger|jpn|kor|chi|zho|rus|ara|hin|nld|dut|pol|tur|dan|swe|nor|fin|ces|hun|ron|ukr|ell|heb|vie|tha|ind|msa)[-_.+ ](?:pt[-_. ]?(?:br|pt)|por(?:[-_. ]?(?:br|pt))?|pt))\b(?![-_.+ ](?:subs?|subtitles?)\b)/i;

// ISO code POR inside a longer language list (Eng.Fre.Ger.Ita.Por.Spa).
const POR_IN_LIST =
  /(?:eng|fre|fra|ger|deu|ita|spa|lat|latino|castellano|rus|hin|hindi|jpn|cze|pol|hun|tur)[\s._-]+por(?:[\s._-]+|$)|(?:^|[\s._-])por[\s._-]+(?:eng|fre|fra|ger|deu|ita|spa|lat|latino|castellano|rus|hin|hindi|jpn|cze|pol|hun|tur)/i;

// Declared dubbed audio without a language (DUBLADO, DUBLAGEM, NACIONAL,
// [DUB]). Dubbed into another language (Dublado.ENG, English Dub) is not it.
const DUBBED = /(?<![a-z0-9])(?:dublad[oa]s?|dublagem|nacional)(?![a-z0-9])|\[\s*dub\s*\]/i;
const DUBBED_FOREIGN =
  /(?<![a-z0-9])(?:dublad[oa]|dub)[\s._-]+(?:eng|en|english|fre|fra|french|ger|deu|german|ita|italian|spa|esp|spanish|latino|rus|russian|hin|hindi|jpn|japanese|kor|korean|chi|chinese)(?![a-z0-9])|(?<![a-z0-9])(?:english|eng|japanese|jpn|spanish|espanol|french|german|italian|korean)[-_. ]+dub(?![a-z0-9])/i;
const dubbedPt = t => DUBBED.test(t) && !DUBBED_FOREIGN.test(t);

// Declared Portuguese subtitles, never audio.
const PT_SUBS =
  /\b(?:(?:subs?|subtitles?|legendas?|legendado|legendada)[-_. ]+(?:pt[-_. ]?(?:br|pt)|por(?:t)?[-_. ](?:br|pt)|portuguese(?:[-_. ](?:brazil(?:ian)?|portugal))?|portugues|brazilian[-_. ]portuguese|pt|por)|(?:pt[-_. ]?(?:br|pt)|por(?:t)?[-_. ](?:br|pt)|portuguese(?:[-_. ](?:brazil(?:ian)?|portugal))?|portugues|brazilian[-_. ]portuguese|pt|por)[-_. ]+(?:subs?|subtitles?|legendas?|legendado|legendada))\b|\[subs?[-_. ]?\[?[^\]\r\n]*?\b(?:pt[-_. ]?(?:br|pt)|por(?:t)?[-_. ](?:br|pt)|portuguese|portugues|pt|por)\b[^\]\r\n]*?\]/i;
const SUBS_ONLY = /\blegendad[oa][-_. ]+apenas\b/i;

// Declared subtitles in the Brazilian convention: [LEG], .LEG., LEGENDADO,
// LEGENDA. "sem/nao legenda" is the opposite and is removed first.
const DECLARED_SUBS = /(?<![a-z0-9])(?:leg|legendad[oa]s?|legendas?)(?![a-z0-9])/i;
const declaredSubs = t => DECLARED_SUBS.test(t.replace(/\b(?:sem|nao)[-_. ]+legendas?\b/gi, ' '));

// Loose Portuguese marker without a track context: a hint, nothing more.
const PT_MARKER =
  /\b(?:pt[-_. ]?(?:br|pt)|por[-_. ](?:br|pt)|portuguese(?:[-_. ](?:brazil(?:ian)?|portugal))?|portugues|brazilian(?:[-_. ]portuguese)?|ptbr)\b/i;

const PT_TAG = /^(?:pt|ptbr|por|pob)$/;
const tagListHasPt = list => list.split(',')
  .map(tok => tok.trim().toLowerCase().replace(/[-_]/g, ''))
  .some(tok => PT_TAG.test(tok));

/**
 * Evidence from a {Tags:...;A=<audio>;S=<subtitles>} block, or null when it
 * is absent or malformed (no readable A=). Portuguese in A= confirms audio;
 * A= without Portuguese vetoes dubbed, with Portuguese only in S= meaning
 * subtitles.
 */
function tagsEvidence(t) {
  const block = /\{\s*tags\s*:([^}]*)\}/i.exec(t);
  if (!block) return null;
  let audio, subs;
  for (const part of block[1].split(';')) {
    const m = /^\s*([as])\s*=\s*(.*)$/i.exec(part);
    if (!m) continue;
    if (m[1].toLowerCase() === 'a') audio = m[2];
    else subs = m[2];
  }
  if (audio === undefined || !/[a-z]{2}/i.test(audio)) return null;
  if (tagListHasPt(audio)) return 'audio';
  if (subs !== undefined && tagListHasPt(subs)) return 'legenda';
  return 'negado';
}

/** Strong, explicit Portuguese-audio evidence: the only kind that beats [LEG]. */
function strongAudio(t) {
  return PT_AUDIO.test(t) || PT_CODE_LIST.test(t) || POR_IN_LIST.test(t)
    || DUAL_MULTI_GROUP.test(t) || DUAL_MULTI_SHORT_GROUP.test(t) || dubbedPt(t);
}

/**
 * Classifies the Portuguese evidence in a release name/subject.
 * Returns 'audio' | 'legenda' | 'negado' | 'indicio' | 'none'.
 */
export function ptEvidence(label) {
  const t = String(label ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (!t) return 'none';
  if (NEGATED.test(t)) return 'negado';
  const tags = tagsEvidence(t);
  if (tags) return tags;
  // Declared subtitles veto dubbed, unless strong audio evidence is present.
  // A Brazilian site/group on its own does not beat an explicit [LEG].
  if (declaredSubs(t) && !strongAudio(t)) return 'legenda';
  if (strongAudio(t)) return 'audio';
  if (PT_SUBS.test(t) || SUBS_ONLY.test(t)) return 'legenda';
  if (PT_MARKER.test(t)) return 'indicio';
  return 'none';
}
