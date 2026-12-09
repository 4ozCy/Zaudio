// Effects: pure functions from a clip (and settings) to a new clip. The editor runs them on the selection or the whole clip.
import { mixDown, peak, resample, type Clip } from './clip.ts';

export const dbToGain = (db: number) => Math.pow(10, db / 20);
export const gainToDb = (g: number) => (g > 0 ? 20 * Math.log10(g) : -Infinity);

const map = (c: Clip, fn: (ch: Float32Array, out: Float32Array) => void): Clip => ({
  rate: c.rate,
  channels: c.channels.map((ch) => {
    const out = new Float32Array(ch.length);
    fn(ch, out);
    return out;
  }),
});

export function gain(c: Clip, db: number): Clip {
  const g = dbToGain(db);
  return map(c, (ch, out) => {
    for (let i = 0; i < ch.length; i++) out[i] = ch[i] * g;
  });
}

/** Scales so the loudest sample sits at `targetDb` (dBFS). Silence stays silent. */
export function normalize(c: Clip, targetDb = -1): Clip {
  const p = peak(c);
  return p > 0 ? gain(c, targetDb - gainToDb(p)) : c;
}

/** Equal-power fade: sounds even to the ear, unlike a straight line. */
export function fade(c: Clip, dir: 'in' | 'out'): Clip {
  return map(c, (ch, out) => {
    const n = ch.length;
    for (let i = 0; i < n; i++) {
      const t = n > 1 ? i / (n - 1) : 1;
      out[i] = ch[i] * Math.sin(((dir === 'in' ? t : 1 - t) * Math.PI) / 2);
    }
  });
}

export function reverse(c: Clip): Clip {
  return map(c, (ch, out) => {
    for (let i = 0, n = ch.length; i < n; i++) out[i] = ch[n - 1 - i];
  });
}

export function invert(c: Clip): Clip {
  return map(c, (ch, out) => {
    for (let i = 0; i < ch.length; i++) out[i] = -ch[i];
  });
}

/** Same signal on every channel, keeping the channel count (so it splices into a stereo clip). */
export function mono(c: Clip): Clip {
  const mix = mixDown(c);
  return { rate: c.rate, channels: c.channels.map(() => mix.slice()) };
}

export function swapChannels(c: Clip): Clip {
  return c.channels.length < 2 ? c : { rate: c.rate, channels: [c.channels[1].slice(), c.channels[0].slice(), ...c.channels.slice(2).map((ch) => ch.slice())] };
}

/** Plays faster or slower; pitch moves with it, like a tape. 2 = twice as fast, half as long. */
export function speed(c: Clip, factor: number): Clip {
  return resample(c, 1 / Math.max(0.05, factor));
}

/** Feedback echo. The tail is cut at the clip's end so the length stays the same. */
export function echo(c: Clip, delayMs: number, feedback: number, mix: number): Clip {
  const d = Math.max(1, Math.round((delayMs / 1000) * c.rate));
  return map(c, (ch, out) => {
    const wet = new Float32Array(ch.length);
    for (let i = 0; i < ch.length; i++) {
      const back = i >= d ? ch[i - d] + wet[i - d] * feedback : 0;
      wet[i] = back;
      out[i] = ch[i] + back * mix;
    }
  });
}

export type FilterType = 'lowpass' | 'highpass' | 'lowshelf' | 'highshelf' | 'peaking';

/** Biquad filter, coefficients from the RBJ Audio EQ Cookbook. */
export function filter(c: Clip, type: FilterType, freq: number, gainDb = 0, q = Math.SQRT1_2): Clip {
  const f = Math.min(freq, c.rate * 0.49);
  const w = (2 * Math.PI * f) / c.rate;
  const cos = Math.cos(w);
  const sin = Math.sin(w);
  const A = Math.pow(10, gainDb / 40);
  const alpha = sin / (2 * q);
  let b0: number, b1: number, b2: number, a0: number, a1: number, a2: number;
  switch (type) {
    case 'lowpass':
      [b0, b1, b2, a0, a1, a2] = [(1 - cos) / 2, 1 - cos, (1 - cos) / 2, 1 + alpha, -2 * cos, 1 - alpha];
      break;
    case 'highpass':
      [b0, b1, b2, a0, a1, a2] = [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2, 1 + alpha, -2 * cos, 1 - alpha];
      break;
    case 'peaking':
      [b0, b1, b2, a0, a1, a2] = [1 + alpha * A, -2 * cos, 1 - alpha * A, 1 + alpha / A, -2 * cos, 1 - alpha / A];
      break;
    case 'lowshelf':
    case 'highshelf': {
      const s = type === 'lowshelf' ? 1 : -1;
      const r = 2 * Math.sqrt(A) * alpha;
      b0 = A * (A + 1 - s * (A - 1) * cos + r);
      b1 = 2 * s * A * (A - 1 - s * (A + 1) * cos);
      b2 = A * (A + 1 - s * (A - 1) * cos - r);
      a0 = A + 1 + s * (A - 1) * cos + r;
      a1 = -2 * s * (A - 1 + s * (A + 1) * cos);
      a2 = A + 1 + s * (A - 1) * cos - r;
      break;
    }
  }
  const [k0, k1, k2, k3, k4] = [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
  return map(c, (ch, out) => {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < ch.length; i++) {
      const x = ch[i];
      const y = k0 * x + k1 * x1 + k2 * x2 - k3 * y1 - k4 * y2;
      out[i] = y;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
    }
  });
}

/** Envelope follower shared by the gate and compressor: fast attack, slower release. */
function envelope(c: Clip, attackMs: number, releaseMs: number): Float32Array {
  const level = new Float32Array(c.channels[0]?.length ?? 0);
  const at = attackMs > 0 ? Math.exp(-1 / ((attackMs / 1000) * c.rate)) : 0;
  const rt = Math.exp(-1 / ((releaseMs / 1000) * c.rate));
  let e = 0;
  for (let i = 0; i < level.length; i++) {
    let x = 0;
    for (const ch of c.channels) x = Math.max(x, Math.abs(ch[i]));
    e = x > e ? at * e + (1 - at) * x : rt * e + (1 - rt) * x;
    level[i] = e;
  }
  return level;
}

/** Mutes everything quieter than the threshold, with a short ramp so the cuts don't click. */
export function gate(c: Clip, thresholdDb: number): Clip {
  const env = envelope(c, 2, 120);
  const th = dbToGain(thresholdDb);
  const smooth = Math.exp(-1 / (0.005 * c.rate));
  const g = new Float32Array(env.length);
  let v = 1;
  for (let i = 0; i < env.length; i++) {
    v = smooth * v + (1 - smooth) * (env[i] >= th ? 1 : 0);
    g[i] = v;
  }
  return map(c, (ch, out) => {
    for (let i = 0; i < ch.length; i++) out[i] = ch[i] * g[i];
  });
}

/** Turns down whatever goes over the threshold by `ratio`, then brings the peak back to where it was. */
export function compress(c: Clip, thresholdDb: number, ratio: number): Clip {
  // Instant attack, so no transient slips past and pins the makeup gain at zero.
  const env = envelope(c, 0, 80);
  const before = peak(c);
  const squashed = map(c, (ch, out) => {
    for (let i = 0; i < ch.length; i++) {
      const lv = gainToDb(env[i]);
      const over = lv - thresholdDb;
      out[i] = over > 0 ? ch[i] * dbToGain(-over * (1 - 1 / ratio)) : ch[i];
    }
  });
  const after = peak(squashed);
  return after > 0 ? gain(squashed, gainToDb(before) - gainToDb(after)) : squashed;
}

/** Soft-clip drive (tanh), level-matched so it adds grit rather than volume. */
export function distort(c: Clip, drive: number): Clip {
  const k = 1 + drive * 0.3;
  const norm = 1 / Math.tanh(k);
  return map(c, (ch, out) => {
    for (let i = 0; i < ch.length; i++) out[i] = Math.tanh(ch[i] * k) * norm;
  });
}

/**
 * Vocal remover: cancels what sits dead centre in a stereo mix (usually the lead voice) by keeping
 * only the left-right difference, then puts the centre's bass back so kick and bass guitar survive.
 * Needs stereo: on mono there is no difference to keep.
 */
export function removeVocals(c: Clip, strength = 1, keepBelowHz = 160): Clip {
  if (c.channels.length < 2) throw new Error('Vocal removal needs a stereo file. This one is mono.');
  const [L, R] = c.channels;
  const mid = { rate: c.rate, channels: [Float32Array.from(L, (x, i) => (x + R[i]) / 2)] };
  const lowMid = filter(mid, 'lowpass', keepBelowHz).channels[0];
  const cut = Float32Array.from(mid.channels[0], (m, i) => (m - lowMid[i]) * strength);
  return { rate: c.rate, channels: c.channels.map((ch) => Float32Array.from(ch, (x, i) => x - cut[i])) };
}
