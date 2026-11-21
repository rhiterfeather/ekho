import assert from 'node:assert/strict';
import { pickDiff, pickSummary } from './library-pick.ts';

const has = new Set(['a', 'b', 'gone.mp3']); // gone.mp3 is missing from disk, so it stays checked
const checked = new Set(['a', 'gone.mp3', 'c', 'd']);
assert.deepEqual(pickDiff(has, checked, ['a', 'c', 'd']), { add: ['c', 'd'], remove: ['b'] });
assert.deepEqual(pickDiff(has, has, ['a', 'b']), { add: [], remove: [] });
assert.equal(pickSummary(3, 1), 'Added 3, removed 1');
assert.equal(pickSummary(0, 2), 'Removed 2');
assert.equal(pickSummary(0, 0), '');

console.log('library-pick ok');
