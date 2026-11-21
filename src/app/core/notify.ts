import { Injectable, signal } from '@angular/core';
import type { NotifyPayload } from '../../../shared/settings';
import { echo } from './echo';

export interface Toast extends NotifyPayload {
  id: number;
}

@Injectable({ providedIn: 'root' })
export class NotifyService {
  readonly toasts = signal<Toast[]>([]);
  private nextId = 1;

  constructor() {
    echo.on<NotifyPayload>('app:notify', (p) => this.show(p.kind, p.message));
  }

  info(message: string): void {
    this.show('info', message);
  }

  error(message: string): void {
    this.show('error', message);
  }

  dismiss(id: number): void {
    this.toasts.update((t) => t.filter((x) => x.id !== id));
  }

  private show(kind: Toast['kind'], message: string): void {
    const id = this.nextId++;
    this.toasts.update((t) => [...t, { id, kind, message }]);
    setTimeout(() => this.dismiss(id), kind === 'error' ? 8000 : 4000);
  }
}
