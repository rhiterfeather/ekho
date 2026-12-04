import { Component, input } from '@angular/core';

/** Three bouncing bars; frozen while not `playing`. Sized by font-size, colored by `color`. */
@Component({
  selector: 'ekho-eq-bars',
  template: `<i></i><i></i><i></i>`,
  host: { '[class.paused]': '!playing()', 'aria-hidden': 'true' },
  styles: `
    :host {
      display: inline-flex;
      align-items: flex-end;
      gap: 2px;
      width: 1em;
      height: 1em;
      vertical-align: middle;
    }
    i {
      flex: 1;
      height: 100%;
      border-radius: 1px;
      background: currentColor;
      transform-origin: bottom;
      animation: eq 0.9s ease-in-out infinite;
      &:nth-child(2) {
        animation-duration: 0.7s;
        animation-delay: -0.3s;
      }
      &:nth-child(3) {
        animation-duration: 1.1s;
        animation-delay: -0.6s;
      }
    }
    :host(.paused) i {
      animation-play-state: paused;
    }
    @keyframes eq {
      0%,
      100% {
        transform: scaleY(0.25);
      }
      50% {
        transform: scaleY(1);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      i {
        animation: none;
        transform: scaleY(0.6);
      }
    }
  `,
})
export class EqBars {
  readonly playing = input(true);
}
