import assert from 'node:assert/strict';
import { findDevice, looksVirtual } from './audio.ts';

const devices = [
  { id: 'a', label: 'Microphone (USB)' },
  { id: 'b', label: 'CABLE Output (VB-Audio Virtual Cable)' },
];
assert.equal(findDevice(devices, 'b', 'old label')?.id, 'b'); // id first
assert.equal(findDevice(devices, 'gone', 'CABLE Output (VB-Audio Virtual Cable)')?.id, 'b'); // id changed: by label
assert.equal(findDevice(devices, 'gone', 'Unplugged'), undefined);

assert.ok(looksVirtual('CABLE Output (VB-Audio Virtual Cable)'));
assert.ok(looksVirtual('VoiceMeeter Output (VB-Audio VoiceMeeter VAIO)'));
assert.ok(looksVirtual('BlackHole 2ch'));
assert.ok(!looksVirtual('Microphone (Blue Yeti)'));
console.log('audio ok');
