import assert from 'node:assert/strict';
import { emptyData, isAudioPath, movePaths, trackName, type EkhoData } from './data.ts';

assert.ok(isAudioPath('Ambience/Rain.mp3'));
assert.ok(isAudioPath('SFX/LOUD.WAV')); // case-insensitive
assert.ok(!isAudioPath('notes.txt'));
assert.ok(!isAudioPath('Music.mp3/readme')); // the dot is in a folder name
assert.ok(!isAudioPath('noextension'));
assert.ok(!isAudioPath('x.constructor')); // own keys only, not Object.prototype
assert.equal(trackName('Music/Battle/Drums.wav'), 'Drums');
assert.equal(trackName('.hidden'), '.hidden');

// movePaths: a.wav -> c.wav, and x.wav -> b.wav (b.wav is already referenced).
const ct = (id: string, path: string) => ({ id, path, loop: false, favorite: id === 't1' });
const d: EkhoData = {
  ...emptyData(),
  tracks: { 'a.wav': { ino: '1', values: { m: 'moved' } }, 'b.wav': { values: { m: 'old' } }, 'x.wav': { values: { m: 'x' } } },
  playlists: [
    {
      id: 'p',
      name: 'P',
      loop: false,
      shuffle: false,
      entries: [
        { id: 'e1', path: 'a.wav' },
        { id: 'e2', path: 'x.wav' },
        { id: 'e3', path: 'b.wav' },
      ],
    },
  ],
  soundboards: [
    {
      id: 's',
      name: 'S',
      sounds: [
        { id: 's1', path: 'b.wav', volume: 1, loop: false },
        { id: 's2', path: 'x.wav', volume: 1, loop: true },
      ],
    },
  ],
  crates: [
    {
      id: 'c',
      name: 'C',
      tracks: [ct('t1', 'b.wav'), ct('t2', 'x.wav'), ct('t3', 'a.wav')],
      pins: ['t2', 't3', 't1'],
      columns: [],
      loopAll: false,
    },
  ],
};
const m = movePaths(
  d,
  new Map([
    ['a.wav', 'c.wav'],
    ['x.wav', 'b.wav'],
  ]),
);
assert.deepEqual(Object.keys(m.tracks).sort(), ['b.wav', 'c.wav']);
assert.equal(m.tracks['b.wav'].values['m'], 'x'); // moved metadata wins
assert.equal(m.tracks['c.wav'].ino, '1');
assert.deepEqual(
  m.playlists[0].entries.map((e) => e.path),
  ['c.wav', 'b.wav', 'b.wav'],
); // playlists may repeat
assert.deepEqual(
  m.soundboards[0].sounds.map((s) => s.id),
  ['s1'],
); // once per board, first wins
assert.deepEqual(
  m.crates[0].tracks.map((t) => [t.id, t.path]),
  [
    ['t1', 'b.wav'],
    ['t3', 'c.wav'],
  ],
);
assert.deepEqual(m.crates[0].pins, ['t3', 't1']); // pin of the dropped track goes, order kept
assert.equal(movePaths(d, new Map()), d);
console.log('data ok');
