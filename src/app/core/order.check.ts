import assert from 'node:assert/strict';
import { moveById, savedOrder } from './order.ts';

const id = (s: string) => s;
assert.deepEqual(moveById(['a', 'b', 'c', 'd'], id, 'a', 'c'), ['b', 'c', 'a', 'd']); // down: takes the target's place
assert.deepEqual(moveById(['a', 'b', 'c', 'd'], id, 'd', 'b'), ['a', 'd', 'b', 'c']); // up
assert.equal(moveById(['a', 'b'], id, 'a', 'a'), null);
assert.equal(moveById(['a', 'b'], id, 'x', 'a'), null);
assert.equal(moveById(['a', 'b'], id, 'a', 'x'), null);
assert.deepEqual(
  moveById([{ n: 1 }, { n: 2 }], (x) => x.n, 2, 1),
  [{ n: 2 }, { n: 1 }],
);

assert.deepEqual(savedOrder(['a', 'b', 'c'], ['c', 'a'], id), ['c', 'a', 'b']);
