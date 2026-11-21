import { opus } from 'prism-media';

/** Bytes of one mixer frame: 20 ms of 48 kHz stereo s16le. */
export const FRAME_BYTES = 3840;
/** Frames waiting for the voice player; beyond this (200 ms) new frames are dropped so latency stays bounded. */
const MAX_QUEUED = 10;

export interface OpusFeed {
  /** Object-mode stream of Opus packets: createAudioResource(stream, { inputType: StreamType.Opus }). */
  stream: opus.Encoder;
  /** Encodes one PCM frame; false when it was dropped (queue full or stream gone). */
  write(pcm: Buffer): boolean;
}

/** PCM frames in, Opus packets out (prism-media picks @discordjs/opus or opusscript). */
export function createOpusFeed(): OpusFeed {
  const stream = new opus.Encoder({ rate: 48000, channels: 2, frameSize: 960 });
  stream.on('error', (err) => console.error('audio: opus encoder error', err.message));
  return {
    stream,
    write(pcm) {
      // Each write is encoded synchronously, so readableLength is the whole queue.
      if (stream.destroyed || stream.readableLength >= MAX_QUEUED) return false;
      stream.write(pcm);
      return true;
    },
  };
}
