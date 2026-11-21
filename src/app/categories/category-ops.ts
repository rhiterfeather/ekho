// Pure edits of EchoData for category/option changes that must reach every track.
import type { CategoryValue, EchoData, TrackMeta } from '../../../shared/data';

const list = (v: CategoryValue): string[] => (Array.isArray(v) ? v : [v]);

/** Rewrites one category's value on every track; `fn` maps a value list to the new list (empty = drop the value). */
function mapValues(d: EchoData, catId: string, fn: (vals: string[]) => string[]): EchoData {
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

/** How many tracks carry the option. */
export function optionUsage(d: EchoData, catId: string, value: string): number {
  return Object.values(d.tracks).filter((t) => t.values[catId] !== undefined && list(t.values[catId]).includes(value)).length;
}

export function addOption(d: EchoData, catId: string, value: string): EchoData {
  const v = value.trim();
  return !v || d.categories.find((c) => c.id === catId)?.options.includes(v) !== false
    ? d
    : { ...d, categories: d.categories.map((c) => (c.id === catId ? { ...c, options: [...c.options, v] } : c)) };
}

/** Renames the option and the value on every track; renaming onto an existing option merges the two. */
export function renameOption(d: EchoData, catId: string, from: string, to: string): EchoData {
  const v = to.trim();
  if (!v || v === from) return d;
  const dedupe = (a: string[]) => [...new Set(a)];
  const next = mapValues(d, catId, (vals) => dedupe(vals.map((x) => (x === from ? v : x))));
  return {
    ...next,
    categories: next.categories.map((c) => (c.id === catId ? { ...c, options: dedupe(c.options.map((o) => (o === from ? v : o))) } : c)),
  };
}

export function deleteOption(d: EchoData, catId: string, value: string): EchoData {
  const next = mapValues(d, catId, (vals) => vals.filter((x) => x !== value));
  return { ...next, categories: next.categories.map((c) => (c.id === catId ? { ...c, options: c.options.filter((o) => o !== value) } : c)) };
}

/** Removes the category and its values from every track. */
export function deleteCategory(d: EchoData, catId: string): EchoData {
  const next = mapValues(d, catId, () => []);
  return { ...next, categories: next.categories.filter((c) => c.id !== catId) };
}
