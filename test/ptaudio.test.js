import test from 'node:test';
import assert from 'node:assert/strict';
import { ptEvidence } from '../src/ptaudio.js';
import { languagesOf, subtitlesOf, toStream } from '../src/streams.js';

test('Portuguese audio: strong evidence in the name (BackupAio patterns)', () => {
  const audio = [
    'Filme.2024.1080p.WEB-DL.DUBLADO',
    'Filme.2024.Dublagem.Nacional.720p',
    'Serie.S01E01.1080p.DUAL-BiOMA',
    'Serie.S01E01.MULTI-Ben.The.Men',
    'Serie.S01E01.DUAL-PiA',
    'Filme.AUDIO.PT-BR.1080p',
    'Filme.PT-PT.Audio.1080p',
    'Filme.2024.pt-BR.ENG.2160p',
    'Filme.2024.ENG.POR.2160p',
    'Filme.Eng.Fre.Ger.Ita.Por.Spa.Multi',
    'Filme.[audio-[EN+PT]].1080p',
    'Filme.[Latino-Inglés-Portugués].1080p',
    'Filme.BRASIL.DUB.1080p',
    'Filme.DUB.BRASIL.1080p',
    'Anime.S01E01.[DUB].1080p',
    '[Grupo] Anime - 01 {Tags:L0;V9;A=ja,ptbr;S=en,ptbr} Multi',
    // Declared subtitles do not hide strong dubbed evidence.
    'Filme.DUBLADO.LEGENDADO.1080p',
    'Anime.S01E01.[LEG].DUAL-SiGLA',
  ];
  for (const name of audio) assert.equal(ptEvidence(name), 'audio', name);
});

test('Portuguese audio: vetoes and loose markers never count as dubbed', () => {
  const cases = [
    ['Filme.NAO.DUBLADO.PT-BR.1080p', 'negado'],
    ['Filme.SEM.DUBLADO.1080p', 'negado'],
    ['Filme.2024.Portuguese.Subtitles.1080p', 'legenda'],
    ['Filme.2024.PT-BR.Legendado.1080p', 'legenda'],
    ['Filme.SUBS.pt-BR.ENG.1080p', 'legenda'],
    ['Anime.S01E01.[LEG].[COMANDOTORRENTS.COM]', 'legenda'],
    // Portuguese only in the subtitle list of the Tags block.
    ['[AnoZu] Anime S01 Dual Audio {Tags:A=ja,en;S=en,ptbr} Multi', 'legenda'],
    ['[AnoZu] Anime S01 Dual Audio {Tags:A=ja,en;S=en} Multi', 'negado'],
    // Loose markers are a hint, not audio.
    ['Filme.2024.PT-BR.1080p', 'indicio'],
    ['Filme.Portuguese.1080p', 'indicio'],
    // Bare Dual/Multi and a Brazilian group alone prove nothing.
    ['Serie.S01E02.MULTi.HDR.DV.2160p.WEB.H265-SUPPLY', 'none'],
    ['Filme.Dual.Audio.1080p', 'none'],
    ['Filme.MULTI-FGT.1080p', 'none'],
    ['Filme.1080p-BiOMA', 'none'],
    ['Filme.English.Dub.1080p', 'none'],
    ['Filme.Dublado.ENG.1080p', 'none'],
  ];
  for (const [name, want] of cases) assert.equal(ptEvidence(name), want, name);
});

test('languagesOf: name proves Portuguese only when tracks are unlabelled', () => {
  const file = audio => ({ audio, subs: [] });
  assert.deepEqual(languagesOf(file([]), 'Filme.DUBLADO.1080p'), ['pt']);
  assert.deepEqual(languagesOf(file(['und']), 'Serie.S01E01.DUAL-BiOMA'), ['pt']);
  assert.deepEqual(languagesOf(file(['mul']), 'Filme.AUDIO.PT-BR'), ['mul', 'pt']);
  // Known tracks are measured from the file and win over the name.
  assert.deepEqual(languagesOf(file(['eng']), 'Filme.DUBLADO.1080p'), ['en']);
  assert.deepEqual(languagesOf(file(['por', 'eng']), 'Filme.NAO.DUBLADO'), ['pt', 'en']);
  // Subtitle-only and loose markers stay out of the audio languages.
  assert.deepEqual(languagesOf(file([]), 'Filme.PT-BR.Legendado'), []);
  assert.deepEqual(languagesOf(file([]), 'Filme.PT-BR.1080p'), []);
  // Other languages keep their previous name-based behaviour.
  assert.deepEqual(languagesOf(file(['eng']), 'Film.German.1080p'), ['en', 'de']);
});

test('subtitlesOf: declared Portuguese subtitles, without an audio flag', () => {
  assert.deepEqual(subtitlesOf({ subs: [] }, 'Filme.PT-BR.Legendado'), ['pt']);
  assert.deepEqual(subtitlesOf({ subs: ['eng'] }, 'Filme.PT-BR.Legendado'), ['en'], 'labelled tracks win');
  assert.deepEqual(subtitlesOf({ subs: [] }, 'Filme.DUBLADO'), []);

  const base = {
    name: 'Filme.2024.DUBLADO', label: 'Filme.2024.DUBLADO', ext: '.mkv', hash: 'abc', farm: 'auto',
    port: 443, sig: '', size: 1e9, seconds: 5400, posted: 1.7e9, res: '1080p', width: 1920, height: 1080,
    vcodec: 'HEVC', acodec: 'AAC', via: 'name', subs: [],
  };
  const dubbed = toStream({ ...base, languages: languagesOf({ audio: [], subs: [] }, base.label) }, 'https://x', ['pt']);
  assert.ok(dubbed.description.includes('⭐ PT 🇧🇷'), 'dubbed file carries the flag AIOStreams reads');
  const subbed = toStream(
    { ...base, name: 'Filme.2024.PT-BR.Legendado', label: 'Filme.2024.PT-BR.Legendado', languages: [], subs: ['pt'] },
    'https://x', ['pt']);
  assert.ok(!subbed.description.includes('🇧🇷'), 'subtitle-only file gets no flag');
  assert.ok(subbed.description.includes('💬 PT'), 'subtitle-only file still shows PT subtitles');
});
