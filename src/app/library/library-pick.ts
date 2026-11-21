/** Add mode: what Save changes. `ordered` = the checked files that exist in the library, in tree order. */
export function pickDiff(has: ReadonlySet<string>, checked: ReadonlySet<string>, ordered: string[]): { add: string[]; remove: string[] } {
  return { add: ordered.filter((p) => !has.has(p)), remove: [...has].filter((p) => !checked.has(p)) };
}

/** "Added 3, removed 1" (empty when nothing changed). */
export function pickSummary(add: number, remove: number): string {
  const text = [add && `added ${add}`, remove && `removed ${remove}`].filter(Boolean).join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
