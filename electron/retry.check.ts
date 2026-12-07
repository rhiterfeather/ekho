import assert from 'node:assert/strict';
import { retryBusy } from './retry.ts';

const failing = (code: string, times: number) => {
  let calls = 0;
  const fn = () => {
    if (++calls <= times) throw Object.assign(new Error(code), { code });
    return 'ok';
  };
  return { fn, calls: () => calls };
};

const busy = failing('EBUSY', 2);
assert.equal(retryBusy(busy.fn), 'ok');
assert.equal(busy.calls(), 3);

const stuck = failing('EPERM', 99);
assert.throws(() => retryBusy(stuck.fn), /EPERM/);
assert.equal(stuck.calls(), 4);

const missing = failing('ENOENT', 1);
assert.throws(() => retryBusy(missing.fn), /ENOENT/);
assert.equal(missing.calls(), 1);

const broken = () => JSON.parse('{');
assert.throws(() => retryBusy(broken), SyntaxError);
console.log('retry ok');
