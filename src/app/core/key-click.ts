import { Directive, ElementRef, inject } from '@angular/core';

/**
 * Keyboard access for a clickable element that can't be a <button> (it holds buttons of its own):
 * focusable, and Enter/Space click it. Keys pressed on a child (its buttons, sliders) are left alone.
 * Set the element's `role` in the template.
 */
@Directive({
  selector: '[echoKeyClick]',
  host: { tabindex: '0', '(keydown.enter)': 'key($event)', '(keydown.space)': 'key($event)' },
})
export class KeyClick {
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);

  protected key(e: Event): void {
    if (e.target !== this.el.nativeElement || (e as KeyboardEvent).repeat) return;
    e.preventDefault(); // Space would scroll the page
    this.el.nativeElement.click();
  }
}
