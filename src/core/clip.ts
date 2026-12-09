// A clip is decoded audio held in memory: one Float32Array per channel, samples in -1..1.
// Every operation returns a new clip and never mutates its input, so undo can keep old clips as they are.

export type Clip = { rate: number; channels: Float32Array[] };
/** Half-open range of sample frames: [start, end). */
export type Range = { start: number; end: number };

export const frames = (c: Clip) => c.channels[0]?.length ?? 0;
export const duration = (c: Clip) => frames(c) / c.rate;
export const bytesOf = (c: Clip) => frames(c) * c.channels.length * 4;

export function empty(rate: number, channelCount: number, length = 0): Clip {
  return { rate, channels: Array.from({ length: channelCount }, () => new Float32Array(length)) };
}

/** Clamps a range into the clip and orders its ends. */
export function clampRange(c: Clip, r: Range): Range {
  const n = frames(c);
  const a = Math.max(0, Math.min(n, Math.round(Math.min(r.start, r.end))));
  const b = Math.max(0, Math.min(n, Math.round(Math.max(r.start, r.end))));
  return { start: a, end: b };
}

export function slice(c: Clip, r: Range): Clip {
  const { start, end } = clampRange(c, r);
  return { rate: c.rate, channels: c.channels.map((ch) => ch.slice(start, end)) };
}

export function remove(c: Clip, r: Range): Clip {
  const { start, end } = clampRange(c, r);
  return {
    rate: c.rate,
    channels: c.channels.map((ch) => {
      const out = new Float32Array(ch.length - (end - start));
      out.set(ch.subarray(0, start), 0);
      out.set(ch.subarray(end), start);
      return out;
    }),
  };
}

/** Puts `part` into `c` at frame `at`, converting its rate and channel count to match. */
export function insert(c: Clip, at: number, part: Clip): Clip {
  const p = conform(part, c.rate, c.channels.length);
  const pos = Math.max(0, Math.min(frames(c), Math.round(at)));
  return {
    rate: c.rate,
    channels: c.channels.map((ch, i) => {
      const add = p.channels[i];
      const out = new Float32Array(ch.length + add.length);
      out.set(ch.subarray(0, pos), 0);
      out.set(add, pos);
      out.set(ch.subarray(pos), pos + add.length);
      return out;
    }),
  };
}

/** Swaps the range for silence of the same length. */
export function silence(c: Clip, r: Range): Clip {
  const { start, end } = clampRange(c, r);
  return {
    rate: c.rate,
    channels: c.channels.map((ch) => {
      const out = ch.slice();
      out.fill(0, start, end);
      return out;
    }),
  };
}

/** Runs `fn` on the range and splices its result back. The result may be longer or shorter (speed change). */
export function applyTo(c: Clip, r: Range, fn: (part: Clip) => Clip): Clip {
  const range = clampRange(c, r);
  if (range.end <= range.start) return c;
  if (range.start === 0 && range.end === frames(c)) return fn(c);
  const done = fn(slice(c, range));
  return insert(remove(c, range), range.start, done);
}

/** Matches channel count (mono is copied out, extra channels are averaged in) and sample rate. */
export function conform(c: Clip, rate: number, channelCount: number): Clip {
  let channels = c.channels;
  if (channels.length !== channelCount) {
    if (channels.length === 1) channels = Array.from({ length: channelCount }, () => c.channels[0].slice());
    else {
      const mix = mixDown(c);
      channels = Array.from({ length: channelCount }, () => mix.slice());
    }
  }
  const out = { rate: c.rate, channels };
  return rate === c.rate ? out : resample(out, rate / c.rate, rate);
}

export function mixDown(c: Clip): Float32Array {
  const n = frames(c);
  const out = new Float32Array(n);
  for (const ch of c.channels) for (let i = 0; i < n; i++) out[i] += ch[i];
  const k = 1 / Math.max(1, c.channels.length);
  for (let i = 0; i < n; i++) out[i] *= k;
  return out;
}

/** Linear-interpolation resample to `ratio` times the length. Used for rate conversion and the speed effect. */
export function resample(c: Clip, ratio: number, rate = c.rate): Clip {
  const n = frames(c);
  const m = Math.max(1, Math.round(n * ratio));
  const step = n > 1 ? (n - 1) / Math.max(1, m - 1) : 0;
  return {
    rate,
    channels: c.channels.map((ch) => {
      const out = new Float32Array(m);
      for (let i = 0; i < m; i++) {
        const x = i * step;
        const j = Math.floor(x);
        const f = x - j;
        out[i] = j + 1 < n ? ch[j] * (1 - f) + ch[j + 1] * f : ch[Math.min(j, n - 1)] ?? 0;
      }
      return out;
    }),
  };
}

/** Largest absolute sample across channels. */
export function peak(c: Clip): number {
  let p = 0;
  for (const ch of c.channels) for (let i = 0; i < ch.length; i++) p = Math.max(p, Math.abs(ch[i]));
  return p;
}

/**
 * Loudest sample in each of `count` buckets over [start, end), across channels, for drawing a waveform.
 * shortcut: long buckets skip samples (reads at most ~2048 per bucket), fine for drawing, not for metering.
 */
export function peaks(c: Clip, start: number, end: number, count: number): Float32Array {
  const out = new Float32Array(count);
  const span = Math.max(0, end - start);
  if (!span || !count) return out;
  const per = span / count;
  const stride = Math.max(1, Math.floor(per / 2048));
  for (let b = 0; b < count; b++) {
    const a = Math.floor(start + b * per);
    const z = Math.min(end, Math.max(a + 1, Math.floor(start + (b + 1) * per)));
    let p = 0;
    for (const ch of c.channels) for (let i = a; i < z; i += stride) p = Math.max(p, Math.abs(ch[i]));
    out[b] = Math.min(1, p);
  }
  return out;
}

/**
 * Lays `top` over `base` starting at frame `at`, each with its own gain. The result is as long as whichever ends later.
 * shortcut: samples are summed with no limiter; loud overlays can clip. Normalize afterwards if they do.
 */
export function mix(base: Clip, top: Clip, at: number, baseGain = 1, topGain = 1): Clip {
  const t = conform(top, base.rate, base.channels.length);
  const pos = Math.max(0, Math.round(at));
  const n = Math.max(frames(base), pos + frames(t));
  return {
    rate: base.rate,
    channels: base.channels.map((ch, c) => {
      const out = new Float32Array(n);
      for (let i = 0; i < ch.length; i++) out[i] = ch[i] * baseGain;
      const add = t.channels[c];
      for (let i = 0; i < add.length; i++) out[pos + i] += add[i] * topGain;
      return out;
    }),
  };
}
