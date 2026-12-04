import { Dialog } from '@angular/cdk/dialog';
import { Component, computed, inject, Injectable, input } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { Rect } from './crop';
import { CropDialog } from './crop-dialog';
import { DataStore } from './data-store';
import { echo, ipcErrorMessage } from './echo';
import { artUrl } from './media';
import { NotifyService } from './notify';

/** The art area of a collection tile: the user's image, else a gradient of `color` with `icon`. Content goes on top. */
@Component({
  selector: 'echo-tile-art',
  template: `
    @if (!art()) {
      <span aria-hidden="true" class="icon">{{ icon() }}</span>
    }
    <ng-content />
  `,
  host: { class: 'art', '[style.--c]': 'color()', '[style.background-image]': 'image()' },
})
export class TileArt {
  readonly icon = input.required<string>();
  readonly art = input<string>();
  /** Gradient color (from tileColors), unused while there's art. */
  readonly color = input<string | null>(null);

  protected readonly image = computed(() => {
    const art = this.art();
    return art ? `url("${artUrl(art)}")` : null;
  });
}

/** "Set image" for collection tiles: pick a file, frame it, store the thumbnail in the library, point the collection at it. */
@Injectable({ providedIn: 'root' })
export class TileArtPicker {
  private readonly store = inject(DataStore);
  private readonly notify = inject(NotifyService);
  private readonly dialog = inject(Dialog);

  async pick(list: 'playlists' | 'soundboards' | 'crates', id: string): Promise<void> {
    const file = await pickImage();
    const root = this.store.root();
    if (!file || !root) return;
    let bitmap: ImageBitmap | undefined;
    try {
      // ponytail: decodes at full size (a 48 MP photo is ~190 MB while the editor is open); pre-shrink if that bites.
      bitmap = await createImageBitmap(file);
      const ref = this.dialog.open<Rect | null>(CropDialog, { data: bitmap, panelClass: 'echo-dialog' });
      const crop = await firstValueFrom(ref.closed, { defaultValue: null });
      if (!crop) return;
      const art = await echo.invoke<string>('store:art', root, await thumbnail(bitmap, crop));
      if (this.store.root() === root) this.store.setArt(list, id, art);
    } catch (err) {
      this.notify.error(`Could not use "${file.name}" as an image: ${ipcErrorMessage(err)}`);
    } finally {
      bitmap?.close();
    }
  }
}

function pickImage(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

// A 16:10 tile is at most ~320px wide, so 640x400 covers it at 2x DPI.
const THUMB_W = 640;
const THUMB_H = 400;

/** The framed part of the image as a THUMB_W x THUMB_H WebP (exactly the tile's shape). */
async function thumbnail(bitmap: ImageBitmap, crop: Rect): Promise<Uint8Array> {
  const x = Math.round(crop.x);
  const y = Math.round(crop.y);
  const w = Math.max(1, Math.min(Math.round(crop.w), bitmap.width - x));
  const h = Math.max(1, Math.min(Math.round(crop.h), bitmap.height - y));
  const img = await createImageBitmap(bitmap, x, y, w, h, { resizeWidth: THUMB_W, resizeHeight: THUMB_H, resizeQuality: 'high' });
  const canvas = new OffscreenCanvas(THUMB_W, THUMB_H);
  canvas.getContext('2d')!.drawImage(img, 0, 0);
  img.close();
  const blob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.85 });
  return new Uint8Array(await blob.arrayBuffer());
}
