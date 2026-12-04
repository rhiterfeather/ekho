import assert from 'node:assert/strict';
import { buildTree, canMoveTo, visibleRows } from './library-tree.ts';

const files = ['Music/Battle/Drums.wav', 'Music/Tavern Theme.wav', 'SFX/Door.mp3', 'top.ogg'].map((path) => ({ path, ino: '1' }));
const { root, nodes, order } = buildTree({ root: 'R', folders: ['Empty', 'Music', 'Music/Battle', 'SFX'], files });

assert.deepEqual(
  root.children.map((c) => c.path),
  ['Empty', 'Music', 'SFX', 'top.ogg'],
); // folders first
assert.deepEqual(nodes.get('Music')!.leaves, ['Music/Battle/Drums.wav', 'Music/Tavern Theme.wav']); // subfolders before files
assert.equal(nodes.get('Music/Battle/Drums.wav')!.depth, 2);
assert.equal(nodes.get('Music/Tavern Theme.wav')!.ext, 'wav');
assert.equal(nodes.get('Music/Tavern Theme.wav')!.name, 'Tavern Theme');
assert.ok(order.get('Music/Battle/Drums.wav')! < order.get('Music/Tavern Theme.wav')!);

assert.deepEqual(
  visibleRows(root, new Set()).map((n) => n.path),
  ['Empty', 'Music', 'SFX', 'top.ogg'],
);
assert.deepEqual(
  visibleRows(root, new Set(['Music'])).map((n) => n.path),
  ['Empty', 'Music', 'Music/Battle', 'Music/Tavern Theme.wav', 'SFX', 'top.ogg'],
);

// Drag-to-move targets
assert.ok(canMoveTo(['Music/Tavern Theme.wav'], 'SFX'));
assert.ok(canMoveTo(['SFX/Door.mp3', 'top.ogg'], 'Music')); // one of them is elsewhere
assert.ok(!canMoveTo(['Music'], 'Music/Battle')); // into its own subfolder
assert.ok(!canMoveTo(['Music'], 'Music')); // into itself
assert.ok(!canMoveTo(['SFX/Door.mp3'], 'SFX')); // already there
assert.ok(!canMoveTo(['Music', 'top.ogg'], '')); // all already in the root
assert.ok(canMoveTo(['Music/Battle'], '')); // up to the root
assert.ok(!canMoveTo([], 'SFX')); // nothing dragged
assert.ok(canMoveTo(['Mus'], 'Music')); // a name prefix is not a parent

console.log('library-tree ok');
