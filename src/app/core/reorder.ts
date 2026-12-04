import { Directive, ElementRef, inject, input, output, signal } from '@angular/core';

/** Items in the saved order; anything unsaved keeps its default position after. */
export function savedOrder<T>(items: readonly T[], order: readonly string[], key: (item: T) => string): T[] {
  const rank = (item: T) => {
    const i = order.indexOf(key(item));
    return i < 0 ? order.length : i;
  };
  return [...items].sort((a, b) => rank(a) - rank(b));
}

/** The item being dragged by an echoReorder element and its list; null for other drags (library files, text). */
let dragging: { id: string; list: Element | null } | null = null;

/**
 * Drag-to-reorder within one list (native drag and drop; the list is the items' parent element): drop an item
 * on another and `moved` fires on the target with the dragged item's id; move it to the target's place
 * (`moveItemInArray` semantics). The target gets the `drop-over` class while an item is over it.
 */
@Directive({
  selector: '[echoReorder]',
  host: {
    draggable: 'true',
    '[class.drop-over]': 'depth() > 0',
    '(pointerdown)': 'grab($event)',
    '(dragstart)': 'start($event)',
    '(dragend)': 'end()',
    '(dragenter)': 'hover(1)',
    '(dragleave)': 'hover(-1)',
    '(dragover)': 'over($event)',
    '(drop)': 'drop($event)',
  },
})
export class Reorder {
  readonly id = input.required<string>({ alias: 'echoReorder' });
  readonly moved = output<string>();

  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);
  /** dragenter/dragleave also fire for children; counting keeps the highlight from flickering. */
  protected readonly depth = signal(0);

  private accepts(): boolean {
    return !!dragging && dragging.id !== this.id() && dragging.list === this.el.nativeElement.parentElement;
  }

  /** A press on a control inside the item (a volume slider): dragging that control must not move the item. */
  private onControl = false;
  protected grab(e: PointerEvent): void {
    this.onControl = !!(e.target as Element).closest?.('input, select, textarea');
  }

  protected start(e: DragEvent): void {
    if (this.onControl) {
      e.preventDefault();
      return;
    }
    dragging = { id: this.id(), list: this.el.nativeElement.parentElement };
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  }

  protected end(): void {
    dragging = null;
  }

  protected hover(step: 1 | -1): void {
    if (this.accepts()) this.depth.update((d) => Math.max(0, d + step));
  }

  protected over(e: DragEvent): void {
    if (this.accepts()) e.preventDefault(); // allows the drop
  }

  protected drop(e: DragEvent): void {
    this.depth.set(0);
    if (!this.accepts()) return;
    e.preventDefault();
    this.moved.emit(dragging!.id);
    dragging = null;
  }
}
