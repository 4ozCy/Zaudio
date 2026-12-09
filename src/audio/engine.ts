// The only file that talks to the native audio library: decode, play, record. Everything else works on plain clips.
import { AudioBuffer, AudioBufferSourceNode, AudioContext, AudioManager, AudioRecorder, decodeAudioData } from 'react-native-audio-api';
import type { Clip } from '../core/clip.ts';

/** Decodes any file the native decoder knows (WAV, MP3, FLAC, Ogg, Opus; M4A/AAC through FFmpeg). */
export async function decodeFile(uri: string): Promise<Clip> {
  const buf = await decodeAudioData(uri);
  if (!buf || !buf.length) throw new Error('The file has no audio ZAudio can read.');
  return { rate: buf.sampleRate, channels: Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i).slice()) };
}

let ctx: AudioContext | null = null;
const context = () => (ctx ??= new AudioContext());

// One native buffer per clip, so replaying the same clip doesn't copy every sample again.
const buffers = new WeakMap<Clip, AudioBuffer>();
function bufferFor(c: Clip): AudioBuffer {
  let b = buffers.get(c);
  if (!b) {
    b = context().createBuffer(c.channels.length, Math.max(1, c.channels[0].length), c.rate);
    // Clip channels are plain ArrayBuffer-backed arrays; the cast only narrows the generic.
    c.channels.forEach((ch, i) => b!.copyToChannel(ch as Float32Array<ArrayBuffer>, i));
    buffers.set(c, b);
  }
  return b;
}

let source: AudioBufferSourceNode | null = null;
let started = { at: 0, from: 0, to: 0, loop: false, rate: 1 };

/** Plays frames [from, to) of the clip; with `loop`, repeats that range until stopped. */
export async function play(c: Clip, from: number, to: number, loop: boolean, onEnded: () => void) {
  stop();
  const audio = context();
  if (audio.state !== 'running') await audio.resume();
  const node = audio.createBufferSource();
  node.buffer = bufferFor(c);
  node.connect(audio.destination);
  const a = from / c.rate;
  const b = Math.max(a + 0.01, to / c.rate);
  if (loop) {
    node.loop = true;
    node.loopStart = a;
    node.loopEnd = b;
    node.start(0, a);
  } else node.start(0, a, b - a);
  node.onended = () => {
    if (source !== node) return;
    source = null;
    onEnded();
  };
  source = node;
  started = { at: audio.currentTime, from: a, to: b, loop, rate: c.rate };
}

export function stop() {
  const node = source;
  source = null;
  if (!node) return;
  node.onended = null;
  try {
    node.stop();
  } catch {
    // Already finished on its own.
  }
}

/** Current playback position in frames, or null when nothing plays. */
export function position(): number | null {
  if (!source || !ctx) return null;
  const t = ctx.currentTime - started.at;
  const len = started.to - started.from;
  const sec = started.loop ? started.from + (t % len) : Math.min(started.to, started.from + t);
  return sec * started.rate;
}

export class MicDeniedError extends Error {
  constructor() {
    super('ZAudio needs microphone access to record. Allow it in Android Settings › Apps › ZAudio › Permissions.');
  }
}

export const REC_RATE = 44100;

export type Recording = { stop: () => Promise<Clip>; pause: () => Promise<void>; resume: () => Promise<void> };

/** Records mono from the microphone into memory. `onLevel` gets the peak of each ~50 ms block (0..1). */
export async function record(onLevel: (peak: number) => void): Promise<Recording> {
  const perm = await AudioManager.requestRecordingPermissions();
  if (perm !== 'Granted') throw new MicDeniedError();
  stop();
  const rec = new AudioRecorder();
  const chunks: Float32Array[] = [];
  rec.onAudioReady({ sampleRate: REC_RATE, bufferLength: REC_RATE / 20, channelCount: 1 }, (e) => {
    const data = e.buffer.getChannelData(0).slice(0, e.numFrames);
    chunks.push(data);
    let p = 0;
    for (let i = 0; i < data.length; i++) p = Math.max(p, Math.abs(data[i]));
    onLevel(p);
  });
  const res = await rec.start();
  if (res.status === 'error') {
    rec.clearOnAudioReady();
    throw new Error(`Recording couldn't start: ${res.message}`);
  }
  return {
    pause: () => rec.pause(),
    resume: () => rec.resume(),
    stop: async () => {
      await rec.stop();
      rec.clearOnAudioReady();
      const out = new Float32Array(chunks.reduce((t, c) => t + c.length, 0));
      let o = 0;
      for (const c of chunks) {
        out.set(c, o);
        o += c.length;
      }
      return { rate: REC_RATE, channels: [out] };
    },
  };
}
