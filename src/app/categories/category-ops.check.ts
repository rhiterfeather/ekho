import assert from 'node:assert/strict';
import {
  addOption,
  deleteCategory,
  deleteOption,
  nextColor,
  optionUsage,
  renameOption,
  sortAllOptions,
  sortValues,
  usageKey,
} from './category-ops.ts';

const base = () =>
  ({
    version: 1,
    categories: [
      { id: 'm', name: 'Mood', type: 'multi', options: ['Calm', 'Tense'], color: '#fff' },
      { id: 't', name: 'Type', type: 'select', options: ['Loop', 'Shot'], color: '#fff' },
    ],
    tracks: {
      a: { values: { m: ['Calm', 'Tense'], t: 'Loop' } },
      b: { values: { m: ['Calm'] } },
      c: { values: {} },
    },
    playlists: [],
    soundboards: [],
    crates: [
      { id: 'c1', name: 'Shows both', tracks: [], pins: [], columns: ['m', 't'], loopAll: false },
      { id: 'c2', name: 'Shows neither', tracks: [], pins: [], columns: [], loopAll: false },
    ],
  }) as never as import('../../../shared/data').EkhoData;

let d = base();
const usage = optionUsage(d.tracks);
assert.equal(usage.get(usageKey('m', 'Calm')), 2);
assert.equal(usage.get(usageKey('t', 'Shot')), undefined);
assert.equal(usage.get(usageKey('t', 'Loop')), 1);
assert.equal(optionUsage({ x: { values: { m: ['Calm', 'Calm'] } } }).get(usageKey('m', 'Calm')), 1); // a track counts once

d = renameOption(d, 'm', 'Calm', 'Chill');
assert.deepEqual(d.tracks['a'].values['m'], ['Chill', 'Tense']);
assert.deepEqual(d.categories[0].options, ['Chill', 'Tense']);
assert.equal(d.tracks['c'], base().tracks['c'] ? d.tracks['c'] : null); // untouched

// merge onto an existing option dedupes
d = renameOption(d, 'm', 'Chill', 'Tense');
assert.deepEqual(d.tracks['a'].values['m'], ['Tense']);
assert.deepEqual(d.categories[0].options, ['Tense']);

// select rename keeps a string
d = renameOption(base(), 't', 'Loop', 'Looped');
assert.equal(d.tracks['a'].values['t'], 'Looped');

// delete removes the value, and the key when it becomes empty
d = deleteOption(base(), 'm', 'Calm');
assert.deepEqual(d.tracks['a'].values['m'], ['Tense']);
assert.ok(!('m' in d.tracks['b'].values));
d = deleteOption(base(), 't', 'Loop');
assert.ok(!('t' in d.tracks['a'].values) && d.tracks['a'].values['m']);

// add: trims, ignores duplicates and blanks
assert.equal(addOption(base(), 'm', 'Calm').categories[0].options.length, 2);
assert.equal(addOption(base(), 'm', '  ').categories[0].options.length, 2);
assert.deepEqual(addOption(base(), 'm', ' Epic ').categories[0].options, ['Calm', 'Epic', 'Tense']);

d = deleteCategory(base(), 'm');
assert.deepEqual(
  d.categories.map((c) => c.id),
  ['t'],
);
assert.deepEqual(d.tracks['a'].values, { t: 'Loop' });
assert.deepEqual(d.tracks['b'].values, {});
assert.deepEqual(d.crates[0].columns, ['t']); // its column goes from every crate
assert.deepEqual(d.crates[1].columns, []); // a crate that didn't show it is unchanged
// default color: first unused, else the first of the least used; colors outside the palette don't count
assert.equal(nextColor([], ['a', 'b', 'c']), 'a');
assert.equal(nextColor(['a', 'c', 'x'], ['a', 'b', 'c']), 'b');
assert.equal(nextColor(['a', 'b', 'c', 'a', 'c'], ['a', 'b', 'c']), 'b');
assert.equal(nextColor(['b', 'a', 'c'], ['a', 'b', 'c']), 'a');

assert.deepEqual(sortValues(['b', 'A', '10', '2']), ['2', '10', 'A', 'b']);
assert.deepEqual(addOption(base(), 'm', 'Brave').categories[0].options, ['Brave', 'Calm', 'Tense']);
const unsorted = { ...base(), categories: [{ ...base().categories[0], options: ['Tense', 'Calm'] }] };
assert.deepEqual(sortAllOptions(unsorted).categories[0].options, ['Calm', 'Tense']);
const sortedData = base();
assert.equal(sortAllOptions(sortedData), sortedData);
console.log('category-ops ok');
