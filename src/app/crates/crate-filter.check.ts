import assert from 'node:assert/strict';
import type { Category } from '../../../shared/data.ts';
import {
  EMPTY,
  activeValues,
  countValues,
  dropStale,
  filterItems,
  has,
  isUsed,
  matchesSearch,
  nextSort,
  sortItems,
  toggleValue,
  valuesOf,
  type Item,
} from './crate-filter.ts';

const cats: Category[] = [
  { id: 'mood', name: 'Mood', type: 'multi', options: ['Calm', 'Tense', 'Epic'], color: '#fff' },
  { id: 'type', name: 'Type', type: 'select', options: ['Loop', 'One-shot'], color: '#fff' },
  { id: 'note', name: 'Note', type: 'text', options: [], color: '#fff' },
];
const items: Item[] = [
  { name: 'Rain', values: { mood: ['Calm'], type: 'Loop', note: 'soft drizzle' } },
  { name: 'Drums', values: { mood: ['Tense', 'Epic'], type: 'Loop' } },
  { name: 'Door Creak', values: { mood: [], type: 'One-shot', note: '' } },
  { name: 'Bare', values: {} },
];
const names = (r: { name: string }[]) => r.map((i) => i.name);
const f = (search: string, filters = {}) => names(filterItems(items, cats, search, filters));

assert.deepEqual(valuesOf(['a', ' ', '']), ['a']);
assert.deepEqual(valuesOf(undefined), []);
// search: names only, case-insensitive (values are not searched)
assert.deepEqual(f('RAIN'), ['Rain']);
assert.deepEqual(f('epic'), []);
assert.deepEqual(f('drizzle'), []);
assert.deepEqual(f('oor cre'), ['Door Creak']);
assert.deepEqual(f('  '), names(items));
assert.ok(!matchesSearch(items[3], 'x'));
// underscores and dashes count as spaces, both ways
assert.ok(has('Fantasy_City', 'fantasy city') && has('Fantasy_City', 'fantasy_city') && has('Fantasy City', 'fantasy_city'));
assert.ok(!has('Fantasy_City', 'fantasy town'));
assert.ok(has('Fantasy-City', 'fantasy city') && has('Fantasy City', 'fantasy-city') && has('Fantasy_City', 'fantasy-city'));
assert.ok(has('Fantasy - City', 'fantasy city') && has('Fantasy – City', 'fantasy city'));
// only separators typed so far: everything still matches
assert.ok(has('Rain', '-') && has('Rain', ' _ - ') && !has('Rain', '-x'));
// OR within a category
assert.deepEqual(f('', { mood: ['Calm', 'Epic'] }), ['Rain', 'Drums']);
// AND across categories
assert.deepEqual(f('', { mood: ['Calm', 'Tense'], type: ['One-shot'] }), []);
assert.deepEqual(f('', { mood: ['Tense'], type: ['Loop'] }), ['Drums']);
// (empty)
assert.deepEqual(f('', { mood: [EMPTY] }), ['Door Creak', 'Bare']);
assert.deepEqual(f('', { mood: [EMPTY, 'Calm'] }), ['Rain', 'Door Creak', 'Bare']);
// text substring (only text categories use strings)
assert.deepEqual(f('', { note: 'DRIZ' }), ['Rain']);
assert.deepEqual(f('', { note: '' }), names(items));
// search + filter combine
assert.deepEqual(f('drum', { type: ['Loop'] }), ['Drums']);
// counts
const c = countValues(items, cats[0]);
assert.deepEqual(c.values, [
  { value: 'Calm', count: 1 },
  { value: 'Tense', count: 1 },
  { value: 'Epic', count: 1 },
]);
assert.equal(c.empty, 2);
assert.deepEqual(countValues([{ name: 'x', values: { type: 'Zed' } }], cats[1]).values, [{ value: 'Zed', count: 1 }]);
assert.ok(isUsed(items, cats[2]) && !isUsed([items[3]], cats[0]));
assert.deepEqual(toggleValue({ mood: ['a'] }, 'mood', 'b'), { mood: ['a', 'b'] });
assert.deepEqual(toggleValue({ mood: ['a', 'b'] }, 'mood', 'a'), { mood: ['b'] });
assert.deepEqual(toggleValue({ note: 'x' }, 'type', EMPTY), { note: 'x', type: [EMPTY] });
// stale values (renamed or deleted elsewhere) drop out; (empty), values in use and text filters stay
assert.deepEqual(dropStale({ mood: ['Calm', 'Gone', EMPTY], type: ['Old'], note: 'zz' }, items), {
  mood: ['Calm', EMPTY],
  type: [],
  note: 'zz',
});
assert.deepEqual(f('', dropStale({ type: ['Old'] }, items)), names(items));

// sort: title (case-insensitive, numeric)
const s = (by: string | null, desc = false, list = items) => names(sortItems(list, { by, desc }));
assert.deepEqual(s(null), ['Bare', 'Door Creak', 'Drums', 'Rain']);
assert.deepEqual(s(null, true), ['Rain', 'Drums', 'Door Creak', 'Bare']);
assert.deepEqual(
  s(null, false, [
    { name: 'track 10', values: {} },
    { name: 'Track 9', values: {} },
  ]),
  ['Track 9', 'track 10'],
);
// a category: empties last in both directions, ties by title ascending
assert.deepEqual(s('type'), ['Drums', 'Rain', 'Door Creak', 'Bare']);
assert.deepEqual(s('type', true), ['Door Creak', 'Drums', 'Rain', 'Bare']);
// multi-value: joined values ("Tense, Epic" > "Calm"); [] and blank count as empty
assert.deepEqual(s('mood'), ['Rain', 'Drums', 'Bare', 'Door Creak']);
assert.deepEqual(s('mood', true), ['Drums', 'Rain', 'Bare', 'Door Creak']);
assert.deepEqual(s('note', true), ['Rain', 'Bare', 'Door Creak', 'Drums']);
assert.notEqual(sortItems(items, { by: null, desc: false }), items); // a copy
// header clicks
assert.deepEqual(nextSort({ by: null, desc: false }, null), { by: null, desc: true });
assert.deepEqual(nextSort({ by: null, desc: true }, 'mood'), { by: 'mood', desc: false });
console.log('crate-filter ok');

// activeValues
assert.deepEqual(activeValues(['a', EMPTY]), ['a', EMPTY]);
assert.deepEqual(activeValues('  rain '), ['rain']);
assert.deepEqual(activeValues('   '), []);
assert.deepEqual(activeValues(' -_ '), []);
assert.deepEqual(activeValues(undefined), []);
