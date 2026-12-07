import assert from 'node:assert/strict';
import { formatTime } from './format-time.ts';

assert.equal(formatTime(0), '0:00');
assert.equal(formatTime(NaN), '0:00');
assert.equal(formatTime(65.9), '1:05');
assert.equal(formatTime(3599), '59:59');
assert.equal(formatTime(3661), '1:01:01');
