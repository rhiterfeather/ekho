// Playlists and crates share one music deck: one track at a time. Each player claims the deck when it starts
// a track, which stops the other. Soundboards are not on the deck; they layer on top.
// ponytail: module state instead of a service; both players are app-wide singletons, and neither has to inject the other.
let stopCurrent: (() => void) | null = null;

/** `stop` (a player's own stop, the same function every time) becomes the deck's source; the previous source stops. */
export function claimDeck(stop: () => void): void {
  const prev = stopCurrent;
  stopCurrent = stop;
  if (prev && prev !== stop) prev();
}
