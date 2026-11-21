import assert from 'node:assert/strict';
import { parseRange } from './http-range.ts';

assert.equal(parseRange(null, 100), null);
assert.deepEqual(parseRange('bytes=0-9', 100), { start: 0, end: 9 });
assert.deepEqual(parseRange('bytes=10-', 100), { start: 10, end: 99 });
assert.deepEqual(parseRange('bytes=-10', 100), { start: 90, end: 99 });
assert.deepEqual(parseRange('bytes=-500', 100), { start: 0, end: 99 });
assert.deepEqual(parseRange('bytes=90-500', 100), { start: 90, end: 99 });
assert.equal(parseRange('bytes=100-', 100), 'invalid');
assert.equal(parseRange('bytes=50-10', 100), 'invalid');
assert.equal(parseRange('bytes=-0', 100), 'invalid');
assert.equal(parseRange('bytes=-', 100), 'invalid');
assert.equal(parseRange('bytes=0-1,5-6', 100), 'invalid');
assert.equal(parseRange('items=0-1', 100), null);
assert.equal(parseRange('bytes=0-', 0), 'invalid');
console.log('http-range ok');
