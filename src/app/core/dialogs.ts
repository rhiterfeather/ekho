import { Dialog, DialogRef, DIALOG_DATA } from '@angular/cdk/dialog';
import { Component, ElementRef, Injectable, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { firstValueFrom } from 'rxjs';

export interface PromptOptions {
  title: string;
  label?: string;
  value?: string;
  okText?: string;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  okText?: string;
  danger?: boolean;
}

@Component({
  selector: 'ekho-prompt-dialog',
  host: { class: 'ekho-dialog-body' },
  template: `
    <h2>{{ opts.title }}</h2>
    <label>
      @if (opts.label) {
        {{ opts.label }}
      }
      <input
        #field
        class="input"
        [value]="value()"
        (input)="value.set(field.value)"
        (keydown.enter)="$event.preventDefault(); ok()"
        spellcheck="false"
      />
    </label>
    <div class="buttons">
      <button class="btn" type="button" (click)="ref.close(null)">Cancel</button>
      <button class="btn primary" type="button" [disabled]="!value().trim()" (click)="ok()">
        {{ opts.okText ?? 'OK' }}
      </button>
    </div>
  `,
})
export class PromptDialog {
  protected readonly opts = inject<PromptOptions>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<string | null>>(DialogRef);
  protected readonly value = signal(this.opts.value ?? '');
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');

  constructor() {
    afterNextRender(() => {
      const el = this.field().nativeElement;
      el.focus();
      el.select();
    });
  }

  // preventDefault on Enter matters: closing returns focus to the button that opened the dialog, and the
  // Enter keypress would otherwise "click" that button and reopen the dialog.
  protected ok(): void {
    const v = this.value().trim();
    if (v) this.ref.close(v);
  }
}

@Component({
  selector: 'ekho-confirm-dialog',
  host: { class: 'ekho-dialog-body' },
  template: `
    <h2>{{ opts.title }}</h2>
    <p class="message">{{ opts.message }}</p>
    <div class="buttons">
      <button class="btn" type="button" (click)="ref.close(false)">Cancel</button>
      <button class="btn" [class.danger]="opts.danger" [class.primary]="!opts.danger" type="button" (click)="ref.close(true)">
        {{ opts.okText ?? 'OK' }}
      </button>
    </div>
  `,
})
export class ConfirmDialog {
  protected readonly opts = inject<ConfirmOptions>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
}

@Injectable({ providedIn: 'root' })
export class DialogService {
  private readonly dialog = inject(Dialog);

  /** Resolves with the trimmed text, or null when cancelled. */
  async prompt(options: PromptOptions): Promise<string | null> {
    const ref = this.dialog.open<string | null>(PromptDialog, { data: options, panelClass: 'ekho-dialog' });
    return (await firstValueFrom(ref.closed, { defaultValue: null })) ?? null;
  }

  async confirm(options: ConfirmOptions): Promise<boolean> {
    const ref = this.dialog.open<boolean>(ConfirmDialog, { data: options, panelClass: 'ekho-dialog' });
    return (await firstValueFrom(ref.closed, { defaultValue: false })) === true;
  }

  // The app's standard wording, so every page asks the same way. `kind` is the lower-case noun ('playlist').
  promptNew(kind: string): Promise<string | null> {
    return this.prompt({ title: `New ${kind}`, label: 'Name', okText: 'Create' });
  }

  promptRename(kind: string, current: string | undefined): Promise<string | null> {
    return this.prompt({ title: `Rename ${kind}`, label: 'Name', value: current, okText: 'Rename' });
  }

  /** For playlists, soundboards and crates: deleting one never touches the audio files. */
  confirmDelete(kind: string, name: string): Promise<boolean> {
    return this.confirm({
      title: `Delete ${kind}`,
      message: `Delete "${name}"? The audio files stay in your library.`,
      okText: 'Delete',
      danger: true,
    });
  }
}
