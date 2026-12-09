// A generated demo sound (a short four-chord riff with a kick), so there's something to edit before you have a file.
import type { Clip } from './clip.ts';

export function demoClip(rate = 44100): Clip {
  const beat = 0.5;
  const chords = [[220, 277.18, 329.63], [174.61, 220, 261.63], [196, 246.94, 293.66], [164.81, 207.65, 246.94]];
  const n = Math.round(rate * beat * 4 * chords.length);
  const l = new Float32Array(n);
  const r = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const b = Math.floor(t / beat);
    const tb = t - b * beat;
    const chord = chords[Math.floor(b / 4) % chords.length];
    const env = Math.exp(-tb * 5);
    let pad = 0;
    for (const f of chord) pad += Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(4 * Math.PI * f * t);
    pad *= 0.09 * (0.35 + 0.65 * env);
    const kick = b % 2 === 0 ? Math.sin(2 * Math.PI * (50 + 90 * Math.exp(-tb * 30)) * tb) * Math.exp(-tb * 9) * 0.55 : 0;
    const hat = b % 2 === 1 ? (Math.random() * 2 - 1) * Math.exp(-tb * 40) * 0.12 : 0;
    const pan = Math.sin(t * 0.8) * 0.25;
    l[i] = pad * (1 - pan) + kick + hat * 0.6;
    r[i] = pad * (1 + pan) + kick + hat;
  }
  return { rate, channels: [l, r] };
}
