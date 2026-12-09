// Undo/redo over whole clips. Each step keeps a full copy, so the stack is capped by memory, not by count.
import { bytesOf, type Clip } from './clip.ts';

export type History = { past: Clip[]; present: Clip; future: Clip[] };

/** shortcut: full copies per step; ~200 MB of samples total. Diff-based undo if people edit hour-long files. */
export const HISTORY_BYTES = 200 * 1024 * 1024;

export const start = (clip: Clip): History => ({ past: [], present: clip, future: [] });

export function push(h: History, next: Clip, budget = HISTORY_BYTES): History {
  const past = [...h.past, h.present];
  let total = bytesOf(next) + past.reduce((t, c) => t + bytesOf(c), 0);
  while (past.length && total > budget) total -= bytesOf(past.shift()!);
  return { past, present: next, future: [] };
}

export function undo(h: History): History {
  if (!h.past.length) return h;
  return { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] };
}

export function redo(h: History): History {
  if (!h.future.length) return h;
  return { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) };
}
