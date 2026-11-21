import { Pipe, type PipeTransform } from '@angular/core';

/** "1 track", "3 tracks". Regular English plurals only: irregular wording ("was/were") stays inline. */
export function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/** Template form of `plural`: {{ count | plural: 'track' }} */
@Pipe({ name: 'plural' })
export class PluralPipe implements PipeTransform {
  transform(n: number, word: string): string {
    return plural(n, word);
  }
}
