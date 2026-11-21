import assert from 'node:assert/strict';
import { hostOf, resolveInput } from './url-input.ts';

assert.equal(resolveInput(' https://example.com/a?b=1 '), 'https://example.com/a?b=1');
assert.equal(resolveInput('http://x.io'), 'http://x.io');
assert.equal(resolveInput('youtube.com'), 'https://youtube.com');
assert.equal(resolveInput('www.example.com/path?q=1'), 'https://www.example.com/path?q=1');
assert.equal(resolveInput('localhost:4200'), 'https://localhost:4200');
assert.equal(resolveInput('tavern music'), 'https://www.google.com/search?q=tavern%20music');
assert.equal(resolveInput('rain'), 'https://www.google.com/search?q=rain');
assert.equal(resolveInput('a.b c'), 'https://www.google.com/search?q=a.b%20c');
assert.equal(hostOf('https://www.example.com/x'), 'example.com');
assert.equal(hostOf('nonsense'), 'nonsense');
console.log('url-input.check ok');
