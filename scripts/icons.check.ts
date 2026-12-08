import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LIST, iconNames } from './icons.mjs';

// The scan sees static, ternary and `icon:` names.
assert.deepEqual(
  iconNames([
    `<span aria-hidden="true" class="icon chev">sell</span> <span class="icon" [class.filled]="x">{{ x ? 'star' : "add" }}</span>`,
    `{ path: '/a', icon: 'grid_view' } <span class="name">not_an_icon</span> 'quoted_but_elsewhere'`,
  ]),
  ['add', 'grid_view', 'sell', 'star'],
);

// Every icon the templates show is in the bundled font.
const bundled = new Set<string>(JSON.parse(fs.readFileSync(LIST, 'utf8')));
const missing = iconNames().filter((n) => !bundled.has(n));
assert.deepEqual(missing, [], 'icons missing from src/fonts/material-symbols-rounded.woff2: run node scripts/icons.mjs');
