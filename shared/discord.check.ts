import assert from 'node:assert/strict';
import { discordOrder, outputsForMode, selectOutput } from './discord.ts';

// Two guilds: g1 has a1 + a2, g2 has b1.
const guilds: Record<string, string> = { a1: 'g1', a2: 'g1', b1: 'g2' };
const guildOf = (id: string) => guilds[id];
const single = (outputs: string[], id: string) => selectOutput(outputs, id, false, guildOf);
const multi = (outputs: string[], id: string) => selectOutput(outputs, id, true, guildOf);

// Single mode: the clicked output becomes the only one; clicking the selected one changes nothing.
assert.deepEqual(single(['local'], 'a1'), ['a1']);
assert.deepEqual(single(['a1'], 'local'), ['local']);
assert.deepEqual(single(['a1'], 'b1'), ['b1']);
assert.deepEqual(single(['a1'], 'a1'), ['a1']);
assert.deepEqual(single([], 'local'), ['local']);
assert.deepEqual(single(['local', 'a1'], 'a1'), ['a1']); // leftovers from multiple mode are dropped

// Multiple mode: toggles; a channel replaces the other selected channel of its guild only.
assert.deepEqual(multi(['local'], 'a1'), ['local', 'a1']);
assert.deepEqual(multi(['local', 'a1'], 'a1'), ['local']);
assert.deepEqual(multi(['local', 'a1'], 'local'), ['a1']);
assert.deepEqual(multi(['a1'], 'a1'), []);
assert.deepEqual(multi(['local', 'a1'], 'b1'), ['local', 'a1', 'b1']);
assert.deepEqual(multi(['local', 'a1', 'b1'], 'a2'), ['local', 'b1', 'a2']);
assert.deepEqual(multi(['gone'], 'a1'), ['gone', 'a1']); // unknown (deleted) channels never block a guild
assert.deepEqual(multi([], 'local'), ['local']);

// Turning multiple outputs off keeps only the first selected output.
assert.deepEqual(outputsForMode(['local', 'a1', 'b1'], false), ['local']);
assert.deepEqual(outputsForMode(['b1', 'local'], false), ['b1']);
assert.deepEqual(outputsForMode([], false), []);
assert.deepEqual(outputsForMode(['local', 'a1'], true), ['local', 'a1']);

// Discord's sidebar order: uncategorized first, then categories by position; positions tie-break by snowflake id.
const cat = (id: string, position: number) => ({ id, position });
const ch = (id: string, position: number, parent: { id: string; position: number } | null) => ({ id, position, parent });
const music = cat('900', 1);
const voice = cat('800', 0);
const order = discordOrder([
  ch('1001', 0, music),
  ch('1002', 3, voice),
  ch('1003', 1, null),
  ch('1004', 0, null),
  ch('999', 2, voice),
  ch('1000', 2, voice), // same position as 999: the older (smaller) id first
]).map((c) => c.id);
assert.deepEqual(order, ['1004', '1003', '999', '1000', '1002', '1001']);
// Same category position: the category with the smaller id first.
assert.deepEqual(
  discordOrder([ch('2', 0, cat('20', 5)), ch('1', 0, cat('10', 5))]).map((c) => c.id),
  ['1', '2'],
);

console.log('discord outputs ok');
