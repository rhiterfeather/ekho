// Pure search/filter/sort semantics for crate tracks (and counts for the filter panel).
import type { Category, CategoryValue } from '../../../shared/data';

/** Filter value meaning "the track has no value in this category". */
export const EMPTY = '\u0000empty';

/** categoryId -> selected values (select/multi/tags, may include EMPTY) or a substring (text). */
export type Filters = Record<string, string[] | string>;

/** Sort column: `by` is a category id, or null for the title. */
export interface Sort {
  by: string | null;
  desc: boolean;
}

export interface Item {
  name: string;
  values: Record<string, CategoryValue>;
}

/** A value as a list of non-blank strings. */
export function valuesOf(v: CategoryValue | undefined): string[] {
  return (Array.isArray(v) ? v : v === undefined ? [] : [v]).filter((s) => s.trim() !== '');
}

/** Lowercase, with each run of spaces, underscores and dashes as one space. */
const normalize = (s: string) => s.toLowerCase().replace(/[\s_\-–—]+/g, ' ');

/** Nothing but spaces, underscores and dashes: not searched for yet. */
const isBlank = (s: string) => !normalize(s).trim();

/** Case-insensitive substring match on the normalized text ("fantasy city" finds Fantasy_City and Fantasy - City, and vice versa). */
export const has = (hay: string, needle: string) => isBlank(needle) || normalize(hay).includes(normalize(needle));

/** What a filter is set to: its selected values, or the typed text (if not blank). */
export function activeValues(f: string[] | string | undefined): string[] {
  return Array.isArray(f) ? f : f && !isBlank(f) ? [f.trim()] : [];
}

export function matchesSearch(item: Item, query: string): boolean {
  return has(item.name, query.trim()); // names only; everything else is a filter
}

/** OR within a category, AND across categories. Empty selections are ignored. */
function matchesFilters(item: Item, categories: readonly Category[], filters: Filters): boolean {
  return categories.every((c) => {
    const f = filters[c.id];
    const vals = valuesOf(item.values[c.id]);
    if (c.type === 'text') return typeof f !== 'string' || isBlank(f) || vals.some((s) => has(s, f.trim()));
    if (!Array.isArray(f) || !f.length) return true;
    return f.some((x) => (x === EMPTY ? vals.length === 0 : vals.includes(x)));
  });
}

export function filterItems<T extends Item>(items: readonly T[], categories: readonly Category[], search: string, filters: Filters): T[] {
  return items.filter((i) => matchesSearch(i, search) && matchesFilters(i, categories, filters));
}

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

/**
 * Sorted copy. A category sorts by its values joined in stored order; tracks without a value go last in both
 * directions. Ties fall back to the title (ascending).
 */
export function sortItems<T extends Item>(items: readonly T[], sort: Sort): T[] {
  const dir = sort.desc ? -1 : 1;
  const keyed = items.map((item) => ({ item, key: sort.by === null ? item.name : valuesOf(item.values[sort.by]).join(', ') }));
  keyed.sort((a, b) => {
    if (!a.key !== !b.key) return a.key ? -1 : 1;
    return dir * collator.compare(a.key, b.key) || collator.compare(a.item.name, b.item.name);
  });
  return keyed.map((k) => k.item);
}

/** Header click: the same column flips direction, another column starts ascending. */
export function nextSort(cur: Sort, by: string | null): Sort {
  return cur.by === by ? { by, desc: !cur.desc } : { by, desc: false };
}

/** Value counts for a list-type category: options first (in order), then unknown values; only values in use. `empty` = items without a value. */
export function countValues(items: readonly Item[], cat: Category): { values: { value: string; count: number }[]; empty: number } {
  const counts = new Map<string, number>();
  let empty = 0;
  for (const i of items) {
    const vals = valuesOf(i.values[cat.id]);
    if (!vals.length) empty++;
    for (const v of new Set(vals)) counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  const order = [...cat.options.filter((o) => counts.has(o)), ...[...counts.keys()].filter((v) => !cat.options.includes(v)).sort()];
  return { values: order.map((value) => ({ value, count: counts.get(value)! })), empty };
}

/** True when any item has a value in the category. */
export function isUsed(items: readonly Item[], cat: Category): boolean {
  return items.some((i) => valuesOf(i.values[cat.id]).length > 0);
}

/**
 * Drops selected values no item has any more (renamed or deleted on the Categories page): they would match nothing,
 * and the filter panel doesn't list them to unselect.
 */
export function dropStale(filters: Filters, items: readonly Item[]): Filters {
  const out: Filters = {};
  for (const [id, f] of Object.entries(filters)) {
    out[id] = Array.isArray(f) ? f.filter((v) => v === EMPTY || items.some((i) => valuesOf(i.values[id]).includes(v))) : f;
  }
  return out;
}

/** Selects or unselects one value of a list-type category. */
export function toggleValue(filters: Filters, catId: string, value: string): Filters {
  const cur = Array.isArray(filters[catId]) ? filters[catId] : [];
  return { ...filters, [catId]: cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value] };
}
