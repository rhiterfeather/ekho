/** Items in the saved order; anything unsaved keeps its default position after. */
export function savedOrder<T>(items: readonly T[], order: readonly string[], key: (item: T) => string): T[] {
  const rank = (item: T) => {
    const i = order.indexOf(key(item));
    return i < 0 ? order.length : i;
  };
  return [...items].sort((a, b) => rank(a) - rank(b));
}

/** A copy of `list` with item `from` moved to item `to`'s place (an ekhoReorder drop); null if either is missing or they're the same. */
export function moveById<T, K>(list: readonly T[], key: (item: T) => K, from: K, to: K): T[] | null {
  const i = list.findIndex((x) => key(x) === from);
  const j = list.findIndex((x) => key(x) === to);
  if (i < 0 || j < 0 || i === j) return null;
  const out = [...list];
  out.splice(j, 0, ...out.splice(i, 1));
  return out;
}
