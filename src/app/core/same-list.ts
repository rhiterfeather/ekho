/** Element-wise equality; use as a computed's `equal` so a rebuilt but identical list doesn't notify dependents. */
export const sameList = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);
