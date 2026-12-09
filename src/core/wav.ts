// WAV (RIFF PCM) writer and reader. The writer is the export path; the reader backs tests and the web preview.
import type { Clip } from './clip.ts';

export type BitDepth = 16 | 24 | 32;

/** 16 and 24 bit are integer PCM; 32 is IEEE float. Samples outside -1..1 clip. */
export function encodeWav(c: Clip, bits: BitDepth = 16): Uint8Array {
  const chs = c.channels.length;
  const n = c.channels[0]?.length ?? 0;
  const bytes = bits / 8;
  const dataSize = n * chs * bytes;
  const buf = new ArrayBuffer(44 + dataSize);
  const v = new DataView(buf);
  const str = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  str(0, 'RIFF');
  v.setUint32(4, 36 + dataSize, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, bits === 32 ? 3 : 1, true);
  v.setUint16(22, chs, true);
  v.setUint32(24, c.rate, true);
  v.setUint32(28, c.rate * chs * bytes, true);
  v.setUint16(32, chs * bytes, true);
  v.setUint16(34, bits, true);
  str(36, 'data');
  v.setUint32(40, dataSize, true);
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (let ch = 0; ch < chs; ch++) {
      const s = Math.max(-1, Math.min(1, c.channels[ch][i]));
      if (bits === 16) v.setInt16(o, Math.round(s < 0 ? s * 0x8000 : s * 0x7fff), true);
      else if (bits === 24) {
        const x = Math.round(s < 0 ? s * 0x800000 : s * 0x7fffff);
        v.setUint8(o, x & 0xff);
        v.setUint8(o + 1, (x >> 8) & 0xff);
        v.setUint8(o + 2, (x >> 16) & 0xff);
      } else v.setFloat32(o, s, true);
      o += bytes;
    }
  }
  return new Uint8Array(buf);
}

/** Reads PCM 8/16/24/32-bit and float WAV. Throws on anything else. */
export function decodeWav(data: Uint8Array): Clip {
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const tag = (o: number) => String.fromCharCode(data[o], data[o + 1], data[o + 2], data[o + 3]);
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('Not a WAV file');
  let o = 12;
  let fmt: { format: number; chs: number; rate: number; bits: number } | null = null;
  while (o + 8 <= data.length) {
    const id = tag(o);
    const size = v.getUint32(o + 4, true);
    if (id === 'fmt ') fmt = { format: v.getUint16(o + 8, true), chs: v.getUint16(o + 10, true), rate: v.getUint32(o + 12, true), bits: v.getUint16(o + 22, true) };
    if (id === 'data') {
      if (!fmt) throw new Error('WAV data before format');
      const { format, chs, rate, bits } = fmt;
      const bytes = bits / 8;
      const n = Math.floor(Math.min(size, data.length - o - 8) / (bytes * chs));
      const channels = Array.from({ length: chs }, () => new Float32Array(n));
      let p = o + 8;
      for (let i = 0; i < n; i++)
        for (let ch = 0; ch < chs; ch++, p += bytes) {
          let s: number;
          if (format === 3 && bits === 32) s = v.getFloat32(p, true);
          else if (bits === 8) s = (v.getUint8(p) - 128) / 128;
          else if (bits === 16) s = v.getInt16(p, true) / 0x8000;
          else if (bits === 24) s = ((v.getUint8(p) | (v.getUint8(p + 1) << 8) | (v.getInt8(p + 2) << 16)) / 0x800000);
          else if (bits === 32) s = v.getInt32(p, true) / 0x80000000;
          else throw new Error(`Unsupported WAV: ${bits}-bit`);
          channels[ch][i] = s;
        }
      return { rate, channels };
    }
    o += 8 + size + (size % 2);
  }
  throw new Error('WAV has no audio data');
}
