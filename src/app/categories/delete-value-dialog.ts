import { DialogRef, DIALOG_DATA } from '@angular/cdk/dialog';
import { Component, inject, signal } from '@angular/core';
import { PluralPipe } from '../core/plural';

export interface DeleteValueOptions {
  value: string;
  /** Tracks that have the value (more than zero). */
  count: number;
  /** The category's other values: where those tracks can move instead. */
  others: string[];
}

/** Closes with the value to move the tracks to, '' to just remove it from them, or undefined when cancelled. */
@Component({
  selector: 'echo-delete-value-dialog',
  imports: [PluralPipe],
  host: { class: 'echo-dialog-body' },
  template: `
    <h2>Delete value</h2>
    <p class="message">Delete "{{ opts.value }}"? {{ opts.count | plural: 'track' }} {{ opts.count === 1 ? 'has' : 'have' }} it.</p>
    <div class="choices" role="radiogroup">
      <label class="choice">
        <input type="radio" name="what" [checked]="!move()" (change)="move.set(false)" />
        Remove it from {{ opts.count === 1 ? 'that track' : 'those tracks' }}
      </label>
      @if (opts.others.length) {
        <label class="choice">
          <input type="radio" name="what" [checked]="move()" (change)="move.set(true)" />
          Change it to
          <select class="input" aria-label="New value" #target (focus)="move.set(true)" (change)="to.set(target.value); move.set(true)">
            @for (o of opts.others; track o) {
              <option [value]="o">{{ o }}</option>
            }
          </select>
        </label>
      }
    </div>
    <div class="buttons">
      <button class="btn" type="button" (click)="ref.close(undefined)">Cancel</button>
      <button class="btn" [class.danger]="!move()" [class.primary]="move()" type="button" (click)="ref.close(move() ? to() : '')">
        {{ move() ? 'Delete and change' : 'Delete' }}
      </button>
    </div>
  `,
  styles: `
    .choices {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .choice {
      flex-direction: row;
      align-items: center;
      gap: 8px;
      min-height: 32px;
      color: var(--text);
      font-size: 13px;
      cursor: pointer;
      input[type='radio'] {
        accent-color: var(--neon-cyan);
      }
      select {
        flex: 1;
        min-width: 0;
      }
    }
  `,
})
export class DeleteValueDialog {
  protected readonly opts = inject<DeleteValueOptions>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<string | undefined>>(DialogRef);
  protected readonly move = signal(false);
  protected readonly to = signal(this.opts.others[0] ?? '');
}
