import test from 'node:test';
import assert from 'node:assert/strict';
import { pickTitles } from '../src/meta.js';

test('a pt-br label counts as Portuguese when pt is selected', () => {
  const rows = [
    { title: 'Título Alemão', lang: 'de', kind: 'label' },
    { title: 'Título Brasileiro', lang: 'pt-br', kind: 'label' },
    { title: 'Título Francês', lang: 'fr', kind: 'label' },
  ];
  assert.deepEqual(pickTitles('Main Title', rows, ['pt', 'en']),
    ['Main Title', 'Título Brasileiro', 'Título Alemão', 'Título Francês']);
});

test('the same title in pt and pt-br is not searched twice', () => {
  const rows = [
    { title: 'Mesmo Título', lang: 'pt', kind: 'label' },
    { title: 'Mesmo Título', lang: 'pt-br', kind: 'label' },
  ];
  assert.deepEqual(pickTitles('Main Title', rows, ['pt']), ['Main Title', 'Mesmo Título']);
});

test('a pt-br alias is preferred over other languages too', () => {
  const rows = [
    { title: 'Alias Alemão', lang: 'de', kind: 'alias' },
    { title: 'Apelido Brasileiro', lang: 'pt-br', kind: 'alias' },
  ];
  assert.deepEqual(pickTitles('Main Title', rows, ['pt']),
    ['Main Title', 'Apelido Brasileiro', 'Alias Alemão']);
});
