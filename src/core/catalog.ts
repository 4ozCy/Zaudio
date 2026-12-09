// The effects the editor offers, with their settings. The UI builds sliders from `params`.
import type { Clip } from './clip.ts';
import * as fx from './effects.ts';

export type Param = { key: string; label: string; min: number; max: number; step: number; value: number; unit: string };
export type Effect = { id: string; name: string; blurb: string; icon: string; params: Param[]; run: (c: Clip, v: Record<string, number>) => Clip };

const p = (key: string, label: string, min: number, max: number, step: number, value: number, unit: string): Param => ({ key, label, min, max, step, value, unit });

export const EFFECTS: Effect[] = [
  { id: 'amplify', name: 'Amplify', blurb: 'Louder or quieter by a set amount.', icon: 'volume-up', params: [p('db', 'Gain', -24, 24, 0.5, 6, 'dB')], run: (c, v) => fx.gain(c, v.db) },
  { id: 'normalize', name: 'Normalize', blurb: 'Brings the loudest peak to the level you pick.', icon: 'equalizer', params: [p('db', 'Peak', -12, 0, 0.5, -1, 'dB')], run: (c, v) => fx.normalize(c, v.db) },
  { id: 'fade-in', name: 'Fade in', blurb: 'Rises from silence across the selection.', icon: 'trending-up', params: [], run: (c) => fx.fade(c, 'in') },
  { id: 'fade-out', name: 'Fade out', blurb: 'Falls to silence across the selection.', icon: 'trending-down', params: [], run: (c) => fx.fade(c, 'out') },
  { id: 'speed', name: 'Speed', blurb: 'Faster or slower. Pitch moves with it, like tape.', icon: 'speed', params: [p('x', 'Speed', 0.5, 2, 0.05, 1.25, '×')], run: (c, v) => fx.speed(c, v.x) },
  { id: 'echo', name: 'Echo', blurb: 'Repeats that trail off.', icon: 'surround-sound', params: [p('ms', 'Delay', 40, 1000, 10, 280, 'ms'), p('fb', 'Feedback', 0, 0.9, 0.05, 0.4, ''), p('mix', 'Mix', 0, 1, 0.05, 0.5, '')], run: (c, v) => fx.echo(c, v.ms, v.fb, v.mix) },
  { id: 'bass', name: 'Bass', blurb: 'Boost or cut the lows (shelf at 120 Hz).', icon: 'graphic-eq', params: [p('db', 'Gain', -15, 15, 0.5, 6, 'dB')], run: (c, v) => fx.filter(c, 'lowshelf', 120, v.db) },
  { id: 'treble', name: 'Treble', blurb: 'Boost or cut the highs (shelf at 6 kHz).', icon: 'graphic-eq', params: [p('db', 'Gain', -15, 15, 0.5, 4, 'dB')], run: (c, v) => fx.filter(c, 'highshelf', 6000, v.db) },
  { id: 'eq', name: 'EQ band', blurb: 'Boost or cut one band anywhere.', icon: 'tune', params: [p('hz', 'Frequency', 60, 12000, 10, 1000, 'Hz'), p('db', 'Gain', -15, 15, 0.5, 4, 'dB'), p('q', 'Width (Q)', 0.3, 8, 0.1, 1, '')], run: (c, v) => fx.filter(c, 'peaking', v.hz, v.db, v.q) },
  { id: 'highpass', name: 'High-pass', blurb: 'Removes rumble below the cutoff.', icon: 'filter-list', params: [p('hz', 'Cutoff', 20, 1000, 5, 100, 'Hz')], run: (c, v) => fx.filter(c, 'highpass', v.hz) },
  { id: 'lowpass', name: 'Low-pass', blurb: 'Removes hiss above the cutoff. Muffles at low settings.', icon: 'filter-list', params: [p('hz', 'Cutoff', 300, 20000, 50, 8000, 'Hz')], run: (c, v) => fx.filter(c, 'lowpass', v.hz) },
  { id: 'gate', name: 'Noise gate', blurb: 'Mutes the quiet parts between sounds.', icon: 'noise-control-off', params: [p('db', 'Threshold', -70, -10, 1, -45, 'dB')], run: (c, v) => fx.gate(c, v.db) },
  { id: 'compress', name: 'Compressor', blurb: 'Evens out loud and quiet parts.', icon: 'compress', params: [p('db', 'Threshold', -40, 0, 1, -18, 'dB'), p('ratio', 'Ratio', 1, 20, 0.5, 4, ':1')], run: (c, v) => fx.compress(c, v.db, v.ratio) },
  { id: 'distort', name: 'Distortion', blurb: 'Soft clipping for grit.', icon: 'whatshot', params: [p('drive', 'Drive', 0, 30, 1, 8, '')], run: (c, v) => fx.distort(c, v.drive) },
  { id: 'vocals', name: 'Remove vocals', blurb: 'Cancels the voice in the middle of a stereo song. Works best on studio mixes; reverb and backing vocals stay.', icon: 'mic-off', params: [p('amt', 'Strength', 0, 1, 0.05, 1, ''), p('hz', 'Keep bass below', 60, 400, 10, 160, 'Hz')], run: (c, v) => fx.removeVocals(c, v.amt, v.hz) },
  { id: 'reverse', name: 'Reverse', blurb: 'Plays backwards.', icon: 'swap-horiz', params: [], run: (c) => fx.reverse(c) },
  { id: 'invert', name: 'Invert', blurb: 'Flips the waveform. Sounds the same alone; fixes phase against other tracks.', icon: 'flip', params: [], run: (c) => fx.invert(c) },
  { id: 'mono', name: 'Mono', blurb: 'Mixes all channels into one signal.', icon: 'merge-type', params: [], run: (c) => fx.mono(c) },
  { id: 'swap', name: 'Swap L/R', blurb: 'Trades the left and right channels.', icon: 'compare-arrows', params: [], run: (c) => fx.swapChannels(c) },
];

export const defaults = (e: Effect) => Object.fromEntries(e.params.map((q) => [q.key, q.value]));
