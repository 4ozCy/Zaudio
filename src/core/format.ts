// Text for people: times, sizes, filenames.

/** 83.456 s gives "1:23.4"; with `ms`, "1:23.456". Hours appear only when needed. */
export function time(sec: number, ms = false): string {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = s % 60;
  const digits = ms ? 3 : 1;
  // Truncate rather than round, so 59.99 never shows as "0:60.0".
  const f = Math.floor(rest * 10 ** digits) / 10 ** digits;
  const sec2 = f.toFixed(digits).padStart(digits + 3, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec2}` : `${m}:${sec2}`;
}

export function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** Filename-safe, never empty, ends in .wav. A clash gets " (2)", " (3)"... instead of overwriting. */
export function exportName(raw: string, taken: string[] = []): string {
  const base = raw.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'ZAudio export';
  const lower = new Set(taken.map((t) => t.toLowerCase()));
  for (let i = 1; ; i++) {
    const name = `${base}${i > 1 ? ` (${i})` : ''}.wav`;
    if (!lower.has(name.toLowerCase())) return name;
  }
}

/** Display name from a picked file: no extension. */
export const titleOf = (fileName: string) => fileName.replace(/\.[a-z0-9]{2,4}$/i, '') || 'Untitled';
