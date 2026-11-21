import assert from 'node:assert/strict';
import { isAudioPath, trackName } from './data.ts';

assert.ok(isAudioPath('Ambience/Rain.mp3'));
assert.ok(isAudioPath('SFX/LOUD.WAV')); // case-insensitive
assert.ok(!isAudioPath('notes.txt'));
assert.ok(!isAudioPath('Music.mp3/readme')); // the dot is in a folder name
assert.ok(!isAudioPath('noextension'));
assert.ok(!isAudioPath('x.constructor')); // own keys only, not Object.prototype
assert.equal(trackName('Music/Battle/Drums.wav'), 'Drums');
assert.equal(trackName('.hidden'), '.hidden');
console.log('data ok');
