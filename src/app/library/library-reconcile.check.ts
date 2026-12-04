import assert from 'node:assert/strict';
import { reconcile } from './library-reconcile.ts';

const t = (ino?: string) => ({ ino, values: {} });
const f = (path: string, ino: string) => ({ path, ino });

// an external rename relinks
let r = reconcile({ 'a/old.wav': t('7') }, [f('a/new.wav', '7')]);
assert.deepEqual([...r.moves], [['a/old.wav', 'a/new.wav']]);
assert.equal(r.inos.size, 0);

// two files with the same ino do not relink
r = reconcile({ 'old.wav': t('7') }, [f('x.wav', '7'), f('y.wav', '7')]);
assert.equal(r.moves.size, 0);

// a target that is already tracked does not relink
r = reconcile({ 'old.wav': t('7'), 'new.wav': t('8') }, [f('new.wav', '7')]);
assert.equal(r.moves.size, 0);
assert.deepEqual([...r.inos], [['new.wav', '7']]);

// ino '0' or missing is ignored
r = reconcile({ 'old.wav': t('0'), 'gone.wav': t() }, [f('new.wav', '0'), f('other.wav', '5')]);
assert.equal(r.moves.size, 0);
assert.equal(r.inos.size, 0);

// each target is used once
r = reconcile({ 'a.wav': t('7'), 'b.wav': t('7') }, [f('c.wav', '7')]);
assert.equal(r.moves.size, 1);

// ino refresh: missing or different, nothing when equal
r = reconcile({ 'a.wav': t(), 'b.wav': t('1'), 'c.wav': t('3') }, [f('a.wav', '2'), f('b.wav', '9'), f('c.wav', '3')]);
assert.deepEqual([...r.inos].sort(), [
  ['a.wav', '2'],
  ['b.wav', '9'],
]);
assert.equal(r.moves.size, 0);

console.log('library-reconcile ok');
