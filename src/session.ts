// App-wide state: the open project (clip + undo history + selection), the clipboard and the saved exports.
import { useSyncExternalStore } from 'react';
import type { Saved } from './audio/files.ts';
import type { Clip, Range } from './core/clip.ts';
import * as history from './core/history.ts';

export type Project = {
  /** Changes when a different file is opened, so screens can replay their intro. */
  id: number;
  name: string;
  history: history.History;
  selection: Range | null;
  /** Insert/playback point, in frames. */
  cursor: number;
  /** Visible part of the waveform, in frames. */
  view: Range;
};

type State = { project: Project | null; clipboard: Clip | null; exports: Saved[] };

// shortcut: the project lives in memory only; if Android kills the app the edit is gone. Autosave a WAV if people ask.
let state: State = { project: null, clipboard: null, exports: [] };
const listeners = new Set<() => void>();

export function setState(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
export const getState = () => state;
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
export const useSession = <T>(select: (s: State) => T) => useSyncExternalStore(subscribe, () => select(state));

let nextId = 1;
const full = (c: Clip): Range => ({ start: 0, end: c.channels[0]?.length ?? 0 });

export function openClip(name: string, clip: Clip) {
  setState({ project: { id: nextId++, name, history: history.start(clip), selection: null, cursor: 0, view: full(clip) } });
}

export function patchProject(patch: Partial<Project>) {
  if (state.project) setState({ project: { ...state.project, ...patch } });
}

/** Replaces the clip with an edited one (undoable). The view widens if the clip got shorter than it. */
export function commit(clip: Clip, patch: Partial<Project> = {}) {
  const p = state.project;
  if (!p) return;
  const n = clip.channels[0]?.length ?? 0;
  const view = p.view.end > n || p.view.end - p.view.start < 2 ? full(clip) : p.view;
  setState({ project: { ...p, history: history.push(p.history, clip), view, cursor: Math.min(p.cursor, n), ...patch } });
}

function travel(fn: (h: history.History) => history.History) {
  const p = state.project;
  if (!p) return;
  const h = fn(p.history);
  if (h === p.history) return;
  setState({ project: { ...p, history: h, selection: null, cursor: 0, view: full(h.present) } });
}
export const undo = () => travel(history.undo);
export const redo = () => travel(history.redo);
