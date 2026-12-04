// Run: node src/app/player/playlist-queue.check.ts
import assert from 'node:assert/strict';
import { HISTORY_MAX, advance, retreat, rebuild, start, track, type QueueCtx, type QueueState } from './playlist-queue.ts';

let seed = 7;
const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const bad = new Set<string>();
const mkCtx = (ids: string[], o: Partial<QueueCtx> = {}): QueueCtx => ({
  ids,
  ok: (i) => !bad.has(i),
  loop: false,
  shuffle: false,
  rand,
  ...o,
});
const S = (s: QueueState | null) => s!;

// Ordered, loop off
{
  const ids = ['a', 'b', 'c'];
  const c = mkCtx(ids);
  assert.equal(S(start(c)).cur, 'a');
  assert.equal(S(start(c, 'b')).cur, 'b');
  assert.equal(S(advance(S(start(c, 'a')), c)).cur, 'b');
  assert.equal(advance(S(start(c, 'c')), c), null, 'end with loop off stops');
  const first = S(start(c, 'a'));
  assert.deepEqual(retreat(first, c, 1).restart, true, 'previous on first restarts');
  assert.equal(retreat(S(start(c, 'b')), c, 4).restart, true, '> 3 s restarts');
  const p = retreat(S(start(c, 'b')), c, 3);
  assert.equal(p.restart, false);
  assert.equal(p.state.cur, 'a', 'exactly 3 s goes back');
}

// Ordered, loop on
{
  const c = mkCtx(['a', 'b', 'c'], { loop: true });
  assert.equal(S(advance(S(start(c, 'c')), c)).cur, 'a', 'wrap to first');
  assert.equal(retreat(S(start(c, 'a')), c, 0).state.cur, 'c', 'previous on first plays last');
  assert.equal(retreat(S(start(c, 'a')), c, 5).restart, true);
}

// Missing / failed entries are skipped
{
  bad.add('b');
  const c = mkCtx(['a', 'b', 'c']);
  assert.equal(S(advance(S(start(c, 'a')), c)).cur, 'c');
  assert.equal(retreat(S(start(c, 'c')), c, 0).state.cur, 'a');
  assert.equal(S(start(c, 'b')).cur, 'c', 'starting on a missing entry moves on');
  bad.add('a');
  bad.add('c');
  assert.equal(start(c), null, 'nothing playable');
  assert.equal(start(mkCtx(['a'], { shuffle: true })), null);
  bad.clear();
}

// Edits while playing
{
  let ids = ['a', 'b', 'c', 'd'];
  let s = S(start(mkCtx(ids), 'b'));
  ids = ['a', 'c', 'd']; // playing entry removed
  assert.equal(S(advance(s, mkCtx(ids))).cur, 'c', 'continues with the entry that followed');
  ids = ['a', 'b', 'x', 'c', 'd']; // entry added after current
  s = S(start(mkCtx(['a', 'b', 'c', 'd']), 'b'));
  assert.equal(S(advance(s, mkCtx(ids))).cur, 'x');
  ids = ['d', 'c', 'b', 'a']; // reordered; idx tracked
  s = track(s, ids);
  assert.equal(S(advance(s, mkCtx(ids))).cur, 'a');
  // removed after reorder tracking: successor in the new order
  s = track(S(start(mkCtx(['a', 'b', 'c']), 'b')), ['a', 'b', 'c']);
  assert.equal(S(advance(s, mkCtx(['a', 'c']))).cur, 'c');
  assert.equal(retreat(s, mkCtx(['a', 'c']), 0).state.cur, 'a', 'previous after removal');
}

// Shuffle bag: every entry once before repeats
{
  const ids = ['a', 'b', 'c', 'd', 'e'];
  const c = mkCtx(ids, { shuffle: true });
  let s = S(start(c, 'c'));
  assert.equal(s.cur, 'c', 'starting entry is first in the bag');
  const seen = [s.cur!];
  for (let i = 0; i < 4; i++) {
    s = S(advance(s, c));
    seen.push(s.cur!);
  }
  assert.deepEqual([...seen].sort(), ids, 'each entry exactly once');
  assert.equal(advance(s, c), null, 'bag empty with loop off stops');

  // loop on: new bag, no back-to-back repeat, many rounds
  const l = mkCtx(ids, { shuffle: true, loop: true });
  s = S(start(l));
  let prev = s.cur;
  for (let round = 0; round < 30; round++) {
    s = S(advance(s, l));
    assert.notEqual(s.cur, prev, 'no immediate repeat');
    prev = s.cur;
  }
  // a single entry may repeat (nothing else to play)
  const one = mkCtx(['a'], { shuffle: true, loop: true });
  assert.equal(S(advance(S(start(one)), one)).cur, 'a');

  // previous walks back through history, then forward replays
  s = S(start(c, 'a'));
  const s2 = S(advance(s, c));
  const s3 = S(advance(s2, c));
  const back = retreat(s3, c, 0);
  assert.equal(back.state.cur, s2.cur);
  assert.equal(retreat(back.state, c, 0).state.cur, 'a');
  assert.equal(S(advance(back.state, c)).cur, s3.cur, 'forward replays the same entry');
  assert.equal(retreat(s, c, 0).restart, true, 'no history restarts');
  assert.equal(retreat(s3, c, 4).restart, true, '3 s rule in shuffle');

  // entries added mid-bag are picked up, removed ones are not played
  let s4 = S(start(mkCtx(['a', 'b'], { shuffle: true }), 'a'));
  const grown = mkCtx(['a', 'b', 'n'], { shuffle: true });
  const got = [S(advance(s4, grown))];
  got.push(S(advance(got[0], grown)));
  assert.deepEqual(got.map((g) => g.cur).sort(), ['b', 'n']);
  s4 = S(start(mkCtx(['a', 'b', 'c'], { shuffle: true }), 'a'));
  assert.ok(!['b'].includes(S(advance(s4, mkCtx(['a', 'c'], { shuffle: true }))).cur!));
}

// shuffle + loop keeps a bounded history
{
  const c = mkCtx(['a', 'b', 'c'], { shuffle: true, loop: true });
  let s = S(start(c));
  for (let i = 0; i < HISTORY_MAX + 50; i++) s = S(advance(s, c));
  assert.equal(s.history.length, HISTORY_MAX);
  assert.equal(s.history.at(-1), s.cur);
}

// Toggling shuffle while playing
{
  const ids = ['a', 'b', 'c', 'd'];
  const on = rebuild(S(start(mkCtx(ids), 'c')), mkCtx(ids, { shuffle: true }));
  assert.equal(on.cur, 'c');
  assert.deepEqual([...on.queue].sort(), ['a', 'b', 'd'], 'new bag without the current track');
  const off = rebuild(on, mkCtx(ids));
  assert.equal(off.cur, 'c');
  assert.equal(S(advance(off, mkCtx(ids))).cur, 'd', 'continues after the current entry in playlist order');
}

console.log('playlist-queue.check OK');
