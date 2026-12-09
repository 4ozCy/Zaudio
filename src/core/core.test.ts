/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyTo, conform, mix, frames, insert, peak, peaks, remove, silence, slice, type Clip } from './clip.ts';
import { EFFECTS, defaults } from './catalog.ts';
import { compress, echo, removeVocals, fade, filter, gain, gate, normalize, reverse, speed } from './effects.ts';
import { push, redo, start, undo } from './history.ts';
import { decodeWav, encodeWav } from './wav.ts';

const RATE = 8000;
const ramp = (n: number, chs = 1): Clip => ({ rate: RATE, channels: Array.from({ length: chs }, (_, c) => Float32Array.from({ length: n }, (_, i) => (i / n) * (c ? -1 : 1))) });
const sine = (hz: number, n = RATE, amp = 0.5): Clip => ({ rate: RATE, channels: [Float32Array.from({ length: n }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / RATE))] });
const rms = (a: Float32Array, from = 0) => Math.sqrt(a.subarray(from).reduce((t, x) => t + x * x, 0) / (a.length - from));

test('slice, remove, insert and silence keep the right lengths and samples', () => {
  const c = ramp(100, 2);
  assert.equal(frames(slice(c, { start: 10, end: 30 })), 20);
  assert.equal(slice(c, { start: 30, end: 10 }).channels[0][0], c.channels[0][10]);
  const cut = remove(c, { start: 10, end: 30 });
  assert.equal(frames(cut), 80);
  assert.equal(cut.channels[0][10], c.channels[0][30]);
  const back = insert(cut, 10, slice(c, { start: 10, end: 30 }));
  assert.deepEqual(back.channels, c.channels);
  const quiet = silence(c, { start: 0, end: 50 });
  assert.equal(peak(slice(quiet, { start: 0, end: 50 })), 0);
  assert.equal(quiet.channels[1][60], c.channels[1][60]);
  assert.notEqual(c.channels[0][20], 0, 'input untouched');
});

test('insert converts mono to stereo and other sample rates', () => {
  const stereo = ramp(10, 2);
  const mono = { rate: RATE * 2, channels: [new Float32Array(20).fill(0.5)] };
  const out = insert(stereo, 5, mono);
  assert.equal(out.channels.length, 2);
  assert.equal(frames(out), 20);
  assert.ok(Math.abs(out.channels[1][7] - 0.5) < 1e-6);
  assert.equal(conform(ramp(10, 2), RATE, 1).channels.length, 1);
});

test('applyTo splices a result of a different length', () => {
  const c = ramp(100);
  const out = applyTo(c, { start: 20, end: 60 }, (p) => speed(p, 2));
  assert.equal(frames(out), 80);
  assert.equal(out.channels[0][0], c.channels[0][0]);
  assert.equal(out.channels[0][79], c.channels[0][99]);
});

test('gain, normalize and fades', () => {
  const c = sine(440);
  assert.ok(Math.abs(peak(gain(c, 6.0206)) - 1) < 1e-3);
  assert.ok(Math.abs(peak(normalize(c, 0)) - 1) < 1e-6);
  assert.equal(peak(normalize({ rate: RATE, channels: [new Float32Array(10)] })), 0);
  const inn = fade({ rate: RATE, channels: [new Float32Array(100).fill(1)] }, 'in');
  assert.equal(inn.channels[0][0], 0);
  assert.ok(Math.abs(inn.channels[0][99] - 1) < 1e-6);
  assert.ok(Math.abs(fade({ rate: RATE, channels: [new Float32Array(100).fill(1)] }, 'out').channels[0][99]) < 1e-6);
});

test('reverse and speed', () => {
  const c = ramp(10);
  assert.equal(reverse(c).channels[0][0], c.channels[0][9]);
  assert.equal(frames(speed(ramp(1000), 0.5)), 2000);
});

test('filters cut the band they should', () => {
  const high = sine(3000);
  const low = sine(100);
  assert.ok(rms(filter(high, 'lowpass', 300).channels[0], 400) < rms(high.channels[0]) * 0.1);
  assert.ok(rms(filter(low, 'lowpass', 300).channels[0], 400) > rms(low.channels[0]) * 0.9);
  assert.ok(rms(filter(low, 'highpass', 1000).channels[0], 400) < rms(low.channels[0]) * 0.1);
  const boosted = filter(low, 'lowshelf', 400, 12);
  assert.ok(rms(boosted.channels[0], 400) > rms(low.channels[0]) * 3);
});

test('gate mutes quiet noise and keeps loud tone', () => {
  const n = RATE;
  const c: Clip = { rate: RATE, channels: [Float32Array.from({ length: n }, (_, i) => (i < n / 2 ? 0.001 * Math.sin(i) : 0.5 * Math.sin((2 * Math.PI * 440 * i) / RATE)))] };
  const g = gate(c, -40);
  assert.ok(peak(slice(g, { start: 1000, end: n / 2 - 100 })) < 1e-4);
  assert.ok(peak(slice(g, { start: n / 2 + 500, end: n })) > 0.45);
});

test('compressor keeps the peak and lifts the quiet part', () => {
  const c: Clip = { rate: RATE, channels: [Float32Array.from({ length: RATE }, (_, i) => (i < RATE / 2 ? 0.9 : 0.1) * Math.sin((2 * Math.PI * 200 * i) / RATE))] };
  const out = compress(c, -20, 8);
  assert.ok(Math.abs(peak(out) - peak(c)) < 1e-3);
  assert.ok(rms(out.channels[0], RATE / 2 + 400) > rms(c.channels[0], RATE / 2 + 400) * 1.5);
});

test('echo repeats the input after the delay', () => {
  const c: Clip = { rate: 1000, channels: [new Float32Array(1000)] };
  c.channels[0][0] = 1;
  const e = echo(c, 100, 0.5, 1).channels[0];
  assert.equal(e[100], 1);
  assert.equal(e[200], 0.5);
});

test('every catalog effect runs on stereo audio and stays finite', () => {
  const c = ramp(4000, 2);
  for (const e of EFFECTS) {
    const out = e.run(c, defaults(e));
    assert.equal(out.channels.length, 2, e.id);
    assert.ok(frames(out) > 0, e.id);
    assert.ok(out.channels.every((ch) => ch.every(Number.isFinite)), e.id);
  }
});

test('peaks finds the loudest sample per bucket', () => {
  const c: Clip = { rate: RATE, channels: [new Float32Array(100)] };
  c.channels[0][75] = -0.8;
  const p = peaks(c, 0, 100, 4);
  assert.deepEqual(Array.from(p).map((x) => Math.round(x * 10) / 10), [0, 0, 0, 0.8]);
});

test('WAV round-trips at 16, 24 and 32 bit', () => {
  const c = ramp(500, 2);
  for (const bits of [16, 24, 32] as const) {
    const back = decodeWav(encodeWav(c, bits));
    assert.equal(back.rate, RATE);
    assert.equal(back.channels.length, 2);
    assert.equal(frames(back), 500);
    const tol = bits === 16 ? 1e-4 : 1e-6;
    for (let i = 0; i < 500; i += 37) assert.ok(Math.abs(back.channels[1][i] - c.channels[1][i]) < tol, `${bits}-bit sample ${i}`);
  }
  assert.throws(() => decodeWav(new Uint8Array(44)));
});

test('history undoes, redoes and drops the oldest steps over budget', () => {
  const a = ramp(10), b = ramp(20), c = ramp(30);
  let h = push(push(start(a), b), c);
  h = undo(h);
  assert.equal(h.present, b);
  h = redo(h);
  assert.equal(h.present, c);
  assert.equal(undo(start(a)).present, a);
  const tight = push(push(start(a), b, 220), c, 220);
  assert.deepEqual(tight.past, [b]);
});

test('time and file name formatting', async () => {
  const { time, exportName, bytes, titleOf } = await import('./format.ts');
  assert.equal(time(83.456), '1:23.4');
  assert.equal(time(59.99), '0:59.9');
  assert.equal(time(3725.5, true), '1:02:05.500');
  assert.equal(exportName('my/song.mp3'), 'my song.wav');
  assert.equal(exportName('  '), 'ZAudio export.wav');
  assert.equal(exportName('take', ['take.wav', 'TAKE (2).wav']), 'take (3).wav');
  assert.equal(bytes(1536), '2 KB');
  assert.equal(titleOf('voice memo.m4a'), 'voice memo');
});

test('demo clip is stereo, in range and four bars long', async () => {
  const { demoClip } = await import('./demo.ts');
  const c = demoClip(8000);
  assert.equal(c.channels.length, 2);
  assert.equal(frames(c), 8000 * 8);
  assert.ok(peak(c) <= 1 && peak(c) > 0.3);
});

test('mix lays one clip over another at a position and grows to fit', () => {
  const base: Clip = { rate: RATE, channels: [new Float32Array(100).fill(0.2), new Float32Array(100).fill(0.2)] };
  const top: Clip = { rate: RATE, channels: [new Float32Array(50).fill(0.5)] };
  const out = mix(base, top, 80, 0.5, 2);
  assert.equal(frames(out), 130);
  assert.equal(out.channels.length, 2);
  assert.ok(Math.abs(out.channels[1][10] - 0.1) < 1e-6);
  assert.ok(Math.abs(out.channels[0][90] - 1.1) < 1e-6);
  assert.ok(Math.abs(out.channels[0][120] - 1) < 1e-6);
});

test('vocal remover cancels the centre, keeps the sides and most of the bass', () => {
  const n = RATE;
  const wave = (hz: number, amp: number) => Float32Array.from({ length: n }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / RATE));
  const centred = (x: Float32Array): Clip => ({ rate: RATE, channels: [x.slice(), x.slice()] });
  assert.ok(rms(removeVocals(centred(wave(1000, 0.4))).channels[0], 800) < 0.02, 'centred voice cancels');
  assert.ok(rms(removeVocals(centred(wave(50, 0.4))).channels[0], 800) > 0.7 * rms(wave(50, 0.4), 800), 'centred bass survives');
  const sideOnly: Clip = { rate: RATE, channels: [wave(600, 0.3), new Float32Array(n)] };
  assert.ok(rms(removeVocals(sideOnly).channels[0], 800) > 0.45 * rms(wave(600, 0.3), 800), 'left-only guitar survives at about half level');
  assert.throws(() => removeVocals(sine(440)), /stereo/);
});
