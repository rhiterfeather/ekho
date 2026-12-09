// Pure edits of EkhoData for category/option changes that must reach every track.
import type { CategoryValue, EkhoData, TrackMeta } from '../../../shared/data';

const list = (v: CategoryValue): string[] => (Array.isArray(v) ? v : [v]);

/** Rewrites one category's value on every track; `fn` maps a value list to the new list (empty = drop the value). */
function mapValues(d: EkhoData, catId: string, fn: (vals: string[]) => string[]): EkhoData {
  const tracks: Record<string, TrackMeta> = {};
  for (const [path, meta] of Object.entries(d.tracks)) {
    const cur = meta.values[catId];
    if (cur === undefined) {
      tracks[path] = meta;
      continue;
    }
    const next = fn(list(cur));
    const { [catId]: _old, ...rest } = meta.values;
    tracks[path] = { ...meta, values: next.length ? { ...rest, [catId]: Array.isArray(cur) ? next : next[0] } : rest };
  }
  return { ...d, tracks };
}

/** How many tracks carry each value, keyed by `usageKey(catId, value)`; one pass over the tracks. */
export function optionUsage(tracks: Record<string, TrackMeta>): Map<string, number> {
  const out = new Map<string, number>();
  for (const t of Object.values(tracks))
    for (const [catId, v] of Object.entries(t.values))
      for (const value of new Set(list(v))) out.set(usageKey(catId, value), (out.get(usageKey(catId, value)) ?? 0) + 1);
  return out;
}
export const usageKey = (catId: string, value: string) => `${catId}\n${value}`;

/** Alphabetical, case-insensitive, numbers in numeric order ("2" before "10"). Options are stored in this order. */
export const sortValues = (values: readonly string[]): string[] =>
  [...values].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true }));

/** Sorts every category's options; returns `d` itself when they already are (so no save is triggered). */
export function sortAllOptions(d: EkhoData): EkhoData {
  let changed = false;
  const categories = d.categories.map((c) => {
    const options = sortValues(c.options);
    if (options.every((o, i) => o === c.options[i])) return c;
    changed = true;
    return { ...c, options };
  });
  return changed ? { ...d, categories } : d;
}

export function addOption(d: EkhoData, catId: string, value: string): EkhoData {
  const v = value.trim();
  return !v || d.categories.find((c) => c.id === catId)?.options.includes(v) !== false
    ? d
    : { ...d, categories: d.categories.map((c) => (c.id === catId ? { ...c, options: sortValues([...c.options, v]) } : c)) };
}

/** Renames the option and the value on every track; renaming onto an existing option merges the two. */
export function renameOption(d: EkhoData, catId: string, from: string, to: string): EkhoData {
  const v = to.trim();
  if (!v || v === from) return d;
  const dedupe = (a: string[]) => [...new Set(a)];
  const next = mapValues(d, catId, (vals) => dedupe(vals.map((x) => (x === from ? v : x))));
  return {
    ...next,
    categories: next.categories.map((c) =>
      c.id === catId ? { ...c, options: sortValues(dedupe(c.options.map((o) => (o === from ? v : o)))) } : c,
    ),
  };
}

export function deleteOption(d: EkhoData, catId: string, value: string): EkhoData {
  const next = mapValues(d, catId, (vals) => vals.filter((x) => x !== value));
  return {
    ...next,
    categories: next.categories.map((c) => (c.id === catId ? { ...c, options: c.options.filter((o) => o !== value) } : c)),
  };
}

/** Removes the category, its values from every track, and its column from every crate. */
export function deleteCategory(d: EkhoData, catId: string): EkhoData {
  const next = mapValues(d, catId, () => []);
  return {
    ...next,
    categories: next.categories.filter((c) => c.id !== catId),
    crates: next.crates.map((c) => (c.columns.includes(catId) ? { ...c, columns: c.columns.filter((id) => id !== catId) } : c)),
  };
}

/** Default color for a new category (`used`: the existing ones' colors): the first palette color nobody uses, else the first of the least used. */
export function nextColor(used: readonly string[], palette: readonly string[]): string {
  const uses = palette.map((p) => used.filter((c) => c === p).length);
  return palette[uses.indexOf(Math.min(...uses))];
}
