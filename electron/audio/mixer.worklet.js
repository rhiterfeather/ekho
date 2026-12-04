// AudioWorklet: the master mix (48 kHz stereo) -> 20 ms frames of interleaved s16le PCM
// (960 samples per channel = 3840 bytes), posted (transferred) to mixer-preload.ts while it says it streams.
const FRAME = 960; // keep in sync with opus.ts FRAME_BYTES and the AudioContext's 48 kHz in mixer-preload.ts

class PcmFrames extends AudioWorkletProcessor {
  frame = new Int16Array(FRAME * 2);
  n = 0;
  on = false;

  constructor() {
    super();
    this.port.onmessage = (e) => {
      this.on = e.data === true;
      this.n = 0;
    };
  }

  process(inputs) {
    if (!this.on) return true; // nothing subscribed: no frames, no messages

    // An input with nothing actively playing into it has no channels: that is silence.
    const [left, right = left] = inputs[0];
    for (let i = 0; i < (left ? left.length : 128); i++) {
      this.frame[this.n * 2] = sample(left?.[i]);
      this.frame[this.n * 2 + 1] = sample(right?.[i]);
      if (++this.n === FRAME) {
        this.port.postMessage(this.frame.buffer, [this.frame.buffer]);
        this.frame = new Int16Array(FRAME * 2);
        this.n = 0;
      }
    }
    return true;
  }
}

function sample(x = 0) {
  return Math.round(Math.max(-1, Math.min(1, x)) * 32767);
}

registerProcessor('ekho-pcm-frames', PcmFrames);
