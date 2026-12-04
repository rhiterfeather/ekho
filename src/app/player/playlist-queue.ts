// Pure play-order decisions for the playlist player (no Angular, so it is checked with plain node).
// State is the current entry plus, for shuffle, a "bag": entries already played, and entries still to come.

export interface QueueCtx {
  /** Entry ids in playlist order (always the live playlist, so edits are picked up). */
  ids: string[];
  /** False for entries that must be skipped (missing file, failed to load). */
  ok: (id: string) => boolean;
  loop: boolean;
  shuffle: boolean;
  rand: () => number;
}

export interface QueueState {
  cur: string | null;
  /** Last known index of `cur` in `ids`: where its successor ends up if `cur` is removed while it plays. */
  idx: number;
  /** Shuffle: entries played so far (the last HISTORY_MAX), oldest first, `cur` last. */
  history: string[];
  /** Shuffle: entries played in the current bag. */
  used: string[];
  /** Shuffle: entries still to play in the current bag. */
  queue: string[];
}

export const EMPTY_QUEUE: QueueState = { cur: null, idx: 0, history: [], used: [], queue: [] };
/** Previous restarts the track when more than this many seconds in. */
export const RESTART_AFTER = 3;
/** Shuffle history kept for Previous; older entries are dropped (shuffle + loop otherwise grows it forever). */
export const HISTORY_MAX = 500;

function shuffled(a: string[], rand: () => number): string[] {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

function mk(ctx: QueueCtx, cur: string, history: string[], used: string[], queue: string[], oldIdx = 0): QueueState {
  const i = ctx.ids.indexOf(cur);
  return { cur, idx: i < 0 ? oldIdx : i, history, used, queue };
}

/** Starts at `entryId` (or the first playable entry / a random one in shuffle). Null when nothing is playable. */
export function start(ctx: QueueCtx, entryId?: string): QueueState | null {
  if (ctx.shuffle) {
    const first = entryId !== undefined && ctx.ids.includes(entryId) && ctx.ok(entryId) ? entryId : undefined;
    const rest = shuffled(
      ctx.ids.filter((i) => i !== first && ctx.ok(i)),
      ctx.rand,
    );
    const cur = first ?? rest.shift();
    return cur === undefined ? null : mk(ctx, cur, [cur], [cur], rest);
  }
  const from = entryId === undefined ? 0 : Math.max(0, ctx.ids.indexOf(entryId));
  const cur = ctx.ids.slice(from).find(ctx.ok);
  return cur === undefined ? null : mk(ctx, cur, [cur], [], []);
}

/** Next entry (skip or track end). Null = stop. */
export function advance(s: QueueState, ctx: QueueCtx): QueueState | null {
  const { ids, ok } = ctx;
  if (!ctx.shuffle) {
    const from = s.cur !== null && ids.includes(s.cur) ? ids.indexOf(s.cur) + 1 : s.idx;
    let id = ids.slice(from).find(ok);
    if (id === undefined && ctx.loop) id = ids.find(ok);
    return id === undefined ? null : mk(ctx, id, [id], [], [], s.idx);
  }
  // Drop removed/unplayable entries from the bag, add entries that appeared since it was made.
  const live = new Set(ids);
  let queue = s.queue.filter((id) => live.has(id) && ok(id));
  const taken = new Set([...s.used, ...queue]);
  const added = ids.filter((id) => ok(id) && !taken.has(id));
  queue = [...queue, ...shuffled(added, ctx.rand)];
  let used = s.used;
  if (!queue.length) {
    if (!ctx.loop) return null;
    queue = shuffled(ids.filter(ok), ctx.rand);
    if (queue.length > 1 && queue[0] === s.cur) queue.push(queue.shift()!); // no back-to-back repeat
    used = [];
  }
  const id = queue[0];
  if (id === undefined) return null;
  return mk(ctx, id, [...s.history, id].slice(-HISTORY_MAX), [...used, id], queue.slice(1), s.idx);
}

/** Previous: restart when `elapsed` > 3 s (or when there is nowhere to go back to), else the previous entry. */
export function retreat(s: QueueState, ctx: QueueCtx, elapsed: number): { state: QueueState; restart: boolean } {
  const restart = { state: s, restart: true };
  if (elapsed > RESTART_AFTER || s.cur === null) return restart;
  const { ids, ok } = ctx;
  if (!ctx.shuffle) {
    const i = ids.includes(s.cur) ? ids.indexOf(s.cur) : s.idx;
    let id = ids.slice(0, i).reverse().find(ok);
    if (id === undefined && ctx.loop) id = [...ids].reverse().find(ok);
    return id === undefined ? restart : { state: mk(ctx, id, [id], [], [], s.idx), restart: false };
  }
  // ponytail: shuffle with no history restarts the track, even with loop on.
  const live = new Set(ids);
  const past = s.history.slice(0, -1).filter((id) => live.has(id) && ok(id));
  const prev = past.at(-1);
  if (prev === undefined) return restart;
  const replay = live.has(s.cur) && ok(s.cur) ? [s.cur] : [];
  const next = mk(
    ctx,
    prev,
    past,
    s.used.filter((id) => id !== s.cur),
    [...replay, ...s.queue],
    s.idx,
  );
  return { state: next, restart: false };
}

/** Shuffle or loop setting changed while `s.cur` plays: keep it playing and rebuild the order around it. */
export function rebuild(s: QueueState, ctx: QueueCtx): QueueState {
  if (s.cur === null) return s;
  if (!ctx.shuffle) return mk(ctx, s.cur, [s.cur], [], [], s.idx);
  const rest = shuffled(
    ctx.ids.filter((i) => i !== s.cur && ctx.ok(i)),
    ctx.rand,
  );
  return mk(ctx, s.cur, [s.cur], [s.cur], rest, s.idx);
}

/** Records the current entry's new index after the playlist was edited. */
export function track(s: QueueState, ids: string[]): QueueState {
  const i = s.cur === null ? -1 : ids.indexOf(s.cur);
  return i < 0 || i === s.idx ? s : { ...s, idx: i };
}
