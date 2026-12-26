import test from 'node:test';
import assert from 'node:assert/strict';
import { toStream } from '../src/streams.js';

const file = (more = {}) => ({
  name: 'Merlin - S01E09', label: 'Merlin - S01E09', ext: '.mp4', hash: 'abc', farm: 'auto', port: 443,
  sig: '', size: 1e9, seconds: 2700, posted: 1.7e9, res: '720p', width: 1280, height: 720,
  languages: ['de'], subs: ['en'], vcodec: 'H264', acodec: 'AAC', via: 'name', ...more,
});

test('AIOStreams: service/cached, audio flag, folderName resolution (issues #2-#4)', () => {
  const s = toStream(file(), 'https://x', ['de'], { type: 'series', year: 2008 });
  assert.equal(s.behaviorHints.service, 'easynews');
  assert.equal(s.behaviorHints.cached, true);
  assert.equal(s.behaviorHints.folderName, 'Merlin - S01E09 720p');
  assert.ok(s.description.includes('⭐ DE 🇩🇪'));
  assert.ok(!s.description.includes('🇬🇧'), 'subtitle language gets no flag');
});

test('AIOStreams: movie year in folderName only when running time fits (issue #5)', () => {
  const movie = file({ name: 'Der Duft von Lavendel (German)', label: 'Der Duft von Lavendel (German)', ext: '.avi', res: '480p', width: 0, height: 0, seconds: 5940 });
  const want = { type: 'movie', year: 2004, seconds: 6180 };
  assert.equal(toStream(movie, 'https://x', ['de'], want).behaviorHints.folderName, 'Der Duft von Lavendel (German) 2004');
  assert.equal(toStream({ ...movie, seconds: 0 }, 'https://x', ['de'], want).behaviorHints.folderName, undefined, 'unknown running time: no year');
  assert.equal(toStream({ ...movie, seconds: 3000 }, 'https://x', ['de'], want).behaviorHints.folderName, undefined, 'running time does not fit: no year');
});

test('AIOStreams: nothing invented when the name already says it', () => {
  const named = file({ name: 'Film.2004.1080p', label: 'Film.2004.1080p', res: '1080p', width: 1920, height: 1080 });
  const s = toStream(named, 'https://x', [], { type: 'movie', year: 2004, seconds: 2700 });
  assert.equal(s.behaviorHints.folderName, undefined);
});
