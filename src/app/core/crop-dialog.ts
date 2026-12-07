import { DialogRef, DIALOG_DATA } from '@angular/cdk/dialog';
import { afterRenderEffect, Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { ASPECT, cropRect, initialView, MAX_ZOOM, panBy, zoomAt, type Rect, type View } from './crop';

// Viewfinder layout (CSS px): the tile-shaped frame, with a margin of dimmed image around it for context.
const FRAME_W = 416;
const FRAME_H = FRAME_W / ASPECT;
const MARGIN = 32;

/** Frames an image for a collection tile: drag to move, wheel/slider to zoom. Closes with the crop (image px) or null. */
@Component({
  selector: 'ekho-crop-dialog',
  host: { class: 'ekho-dialog-body crop-dialog' },
  template: `
    <h2>Position image</h2>
    <div class="stage">
      <canvas
        #canvas
        tabindex="0"
        aria-label="Image position. Drag or use the arrow keys to move it; use the mouse wheel or plus and minus to zoom."
        [class.dragging]="drag !== null"
        (pointerdown)="grab($event)"
        (pointermove)="move($event)"
        (pointerup)="drag = null"
        (pointercancel)="drag = null"
        (wheel)="wheel($event)"
        (keydown)="key($event)"
      ></canvas>
      <div class="frame"></div>
    </div>
    @let z = log(view().zoom);
    <div class="zoom">
      <span aria-hidden="true" class="icon">zoom_out</span>
      <input
        class="slider"
        type="range"
        min="0"
        [max]="maxLog"
        step="0.001"
        aria-label="Zoom"
        [value]="z"
        [style.--p]="(z / maxLog) * 100 + '%'"
        #zoomInput
        (input)="zoomTo(exp(+zoomInput.value))"
      />
      <span aria-hidden="true" class="icon">zoom_in</span>
    </div>
    <div class="buttons">
      <button class="btn reset" type="button" (click)="view.set(initial)">
        <span aria-hidden="true" class="icon">restart_alt</span>Reset
      </button>
      <button class="btn" type="button" (click)="ref.close(null)">Cancel</button>
      <button class="btn primary" type="button" (click)="ref.close(crop())">Save</button>
    </div>
  `,
  styles: `
    :host(.crop-dialog) {
      width: ${FRAME_W + 2 * MARGIN + 40}px; /* + the dialog body's padding */
    }
    .stage {
      position: relative;
      overflow: hidden;
      border-radius: 8px;
      background: var(--bg-0);
    }
    canvas {
      display: block;
      width: ${FRAME_W + 2 * MARGIN}px;
      height: ${FRAME_H + 2 * MARGIN}px;
      cursor: grab;
      touch-action: none;
      &.dragging {
        cursor: grabbing;
      }
      &:focus-visible {
        outline: 2px solid var(--yellow);
        outline-offset: -2px;
      }
    }
    /* The tile's shape; everything outside it is dimmed. */
    .frame {
      position: absolute;
      inset: ${MARGIN}px;
      border-radius: 8px;
      box-shadow:
        0 0 0 1px var(--text-faint),
        0 0 0 999px color-mix(in srgb, var(--bg-0) 65%, transparent);
      pointer-events: none;
    }
    .zoom {
      display: flex;
      align-items: center;
      gap: 8px;
      color: var(--text-dim);
      input {
        flex: 1;
      }
    }
    .reset {
      margin-right: auto;
    }
  `,
})
export class CropDialog {
  private readonly bitmap = inject<ImageBitmap>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<Rect | null>>(DialogRef);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  private readonly img = { w: this.bitmap.width, h: this.bitmap.height };
  protected readonly initial = initialView(this.img);
  protected readonly view = signal<View>(this.initial);
  protected drag: { x: number; y: number } | null = null;

  protected readonly log = Math.log;
  protected readonly exp = Math.exp;
  protected readonly maxLog = Math.log(MAX_ZOOM); // the slider is logarithmic, so each step zooms by the same factor

  constructor() {
    afterRenderEffect(() => this.draw(this.view()));
  }

  /** CSS px -> image px at the current zoom. */
  private get scale(): number {
    return cropRect(this.img, this.view()).w / FRAME_W;
  }

  protected crop(): Rect {
    return cropRect(this.img, this.view());
  }

  protected zoomTo(zoom: number, fx = 0.5, fy = 0.5): void {
    this.view.update((v) => zoomAt(this.img, v, zoom, fx, fy));
  }

  private pan(dx: number, dy: number): void {
    this.view.update((v) => panBy(this.img, v, dx * this.scale, dy * this.scale));
  }

  protected grab(e: PointerEvent): void {
    if (e.button !== 0) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    this.drag = { x: e.clientX, y: e.clientY };
  }

  protected move(e: PointerEvent): void {
    if (!this.drag) return;
    this.pan(e.clientX - this.drag.x, e.clientY - this.drag.y);
    this.drag = { x: e.clientX, y: e.clientY };
  }

  protected wheel(e: WheelEvent): void {
    e.preventDefault();
    // Zoom toward the pointer, as maps and photo viewers do.
    this.zoomTo(this.view().zoom * Math.exp(-e.deltaY * 0.002), (e.offsetX - MARGIN) / FRAME_W, (e.offsetY - MARGIN) / FRAME_H);
  }

  protected key(e: KeyboardEvent): void {
    const step = e.shiftKey ? 2 : 20; // CSS px
    const z = this.view().zoom;
    const act: Record<string, () => void> = {
      ArrowLeft: () => this.pan(-step, 0),
      ArrowRight: () => this.pan(step, 0),
      ArrowUp: () => this.pan(0, -step),
      ArrowDown: () => this.pan(0, step),
      '+': () => this.zoomTo(z * 1.1),
      '=': () => this.zoomTo(z * 1.1),
      '-': () => this.zoomTo(z / 1.1),
    };
    if (!act[e.key]) return;
    e.preventDefault();
    act[e.key]();
  }

  private draw(v: View): void {
    const c = this.canvas().nativeElement;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round((FRAME_W + 2 * MARGIN) * dpr);
    c.height = Math.round((FRAME_H + 2 * MARGIN) * dpr);
    // The frame's crop, widened by the margin; drawImage clips whatever falls past the image's edges.
    const r = cropRect(this.img, v);
    const m = MARGIN * (r.w / FRAME_W);
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.bitmap, r.x - m, r.y - m, r.w + 2 * m, r.h + 2 * m, 0, 0, c.width, c.height);
  }
}
