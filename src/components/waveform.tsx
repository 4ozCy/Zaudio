// The editor's waveform and its overview strip. Dragging a selection, its handles or the zoom window runs on
// the UI thread (shared values); React hears only the final range when the finger lifts.
import { memo, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { frames, peaks, type Clip, type Range } from '../core/clip.ts';
import { time } from '../core/format.ts';
import { CSS_EASE_OUT } from '../motion.ts';
import { colors, space, tint } from '../theme.ts';
import { GROW } from './vfx.tsx';

const BAR = 3;
const HANDLE_HIT = 26;
const hidden = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;

// After an edit the bars spring back up from a squash, so you see the change land.
const RESHAPE = {
  '0%': { transform: [{ scaleY: 0.35 }] },
  '65%': { transform: [{ scaleY: 1.1 }] },
  '100%': { transform: [{ scaleY: 1 }] },
};
// Each clip version gets a number, so the bars remount (and replay) only when the audio itself changed.
const versions = new WeakMap<Clip, number>();
let nextVersion = 1;
const versionOf = (c: Clip) => versions.get(c) ?? (versions.set(c, nextVersion), nextVersion++);

/** Mirrored bars, one per bucket. Memoized: selection drags never re-render these. */
export const Bars = memo(function Bars({ values, height, color, intro }: { values: Float32Array; height: number; color: string; intro: boolean }) {
  const reduced = useReducedMotion();
  const n = values.length;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', height }} {...hidden}>
      {Array.from(values, (v, i) => (
        <Animated.View
          key={i}
          style={[
            { width: BAR - 1, marginRight: 1, height: Math.max(2, Math.sqrt(v) * height * 0.96), borderRadius: 1, backgroundColor: color },
            reduced
              ? null
              : intro
                ? { animationName: GROW, animationDuration: '600ms', animationDelay: `${Math.round((i / Math.max(1, n)) * 500)}ms`, animationFillMode: 'backwards', animationTimingFunction: CSS_EASE_OUT }
                : { animationName: RESHAPE, animationDuration: '380ms', animationDelay: `${Math.round((i / Math.max(1, n)) * 160)}ms`, animationFillMode: 'backwards', animationTimingFunction: CSS_EASE_OUT },
          ]}
        />
      ))}
    </View>
  );
});

export function Waveform({
  clip,
  seed,
  view,
  selection,
  cursor,
  playhead,
  intro,
  height = 168,
  onSelect,
  onCursor,
}: {
  clip: Clip;
  seed: string;
  view: Range;
  selection: Range | null;
  cursor: number;
  /** Playback position in frames, or -1. */
  playhead: SharedValue<number>;
  /** Grow the bars in (first open of a file). */
  intro: boolean;
  height?: number;
  onSelect: (r: Range | null) => void;
  onCursor: (frame: number) => void;
}) {
  const [width, setWidth] = useState(0);
  const count = Math.max(1, Math.floor(width / BAR));
  const values = useMemo(() => (width ? peaks(clip, view.start, view.end, count) : new Float32Array(0)), [clip, view.start, view.end, count, width]);
  const total = frames(clip);

  const w = useSharedValue(0);
  const vs = useSharedValue(view.start);
  const ve = useSharedValue(view.end);
  const a = useSharedValue(selection?.start ?? -1);
  const b = useSharedValue(selection?.end ?? -1);
  const mode = useSharedValue(0); // 0 new selection, 1 moving start, 2 moving end
  const anchor = useSharedValue(0);
  const startX = useSharedValue(0);
  const dragging = useSharedValue(false);

  useEffect(() => {
    vs.set(view.start);
    ve.set(view.end);
  }, [view.start, view.end, vs, ve]);
  useEffect(() => {
    a.set(selection?.start ?? -1);
    b.set(selection?.end ?? -1);
  }, [selection, a, b]);

  const pan = usePanGesture({
    minDistance: 0,
    onBegin: (e) => {
      'worklet';
      const span = ve.get() - vs.get();
      const f = Math.round(vs.get() + (e.x / Math.max(1, w.get())) * span);
      startX.set(e.x);
      dragging.set(false);
      anchor.set(Math.min(total, Math.max(0, f)));
      mode.set(0);
      if (a.get() >= 0) {
        const pa = ((a.get() - vs.get()) / span) * w.get();
        const pb = ((b.get() - vs.get()) / span) * w.get();
        if (Math.abs(e.x - pb) < HANDLE_HIT) mode.set(2);
        else if (Math.abs(e.x - pa) < HANDLE_HIT) mode.set(1);
      }
    },
    onUpdate: (e) => {
      'worklet';
      const span = ve.get() - vs.get();
      const f = Math.min(total, Math.max(0, Math.round(vs.get() + (e.x / Math.max(1, w.get())) * span)));
      if (mode.get() === 1) {
        a.set(f);
        dragging.set(true);
      } else if (mode.get() === 2) {
        b.set(f);
        dragging.set(true);
      } else if (dragging.get() || Math.abs(e.x - startX.get()) > 8) {
        dragging.set(true);
        a.set(anchor.get());
        b.set(f);
      }
    },
    onFinalize: () => {
      'worklet';
      if (!dragging.get()) {
        if (mode.get() === 0) scheduleOnRN(onCursor, anchor.get());
        return;
      }
      const lo = Math.min(a.get(), b.get());
      const hi = Math.max(a.get(), b.get());
      a.set(lo);
      b.set(hi);
      scheduleOnRN(onSelect, hi - lo > 1 ? { start: lo, end: hi } : null);
    },
  });

  const overlay = useAnimatedStyle(() => {
    const span = Math.max(1, ve.get() - vs.get());
    const lo = Math.min(a.get(), b.get());
    const hi = Math.max(a.get(), b.get());
    const left = ((lo - vs.get()) / span) * w.get();
    const right = ((hi - vs.get()) / span) * w.get();
    return { opacity: a.get() >= 0 ? 1 : 0, transform: [{ translateX: left }], width: Math.max(2, right - left) };
  });
  const head = useAnimatedStyle(() => {
    const span = Math.max(1, ve.get() - vs.get());
    const p = playhead.get();
    return { opacity: p >= vs.get() && p <= ve.get() ? 1 : 0, transform: [{ translateX: ((p - vs.get()) / span) * w.get() - 1 }] };
  });

  const span = Math.max(1, view.end - view.start);
  const cursorX = ((cursor - view.start) / span) * width;
  const ink = tint(seed).ink;

  return (
    <View style={{ gap: 6 }}>
      <GestureDetector gesture={pan}>
        <View
          accessible
          accessibilityLabel={`Waveform, ${time(span / clip.rate)} shown. ${selection ? `Selected ${time(selection.start / clip.rate)} to ${time(selection.end / clip.rate)}.` : 'Nothing selected.'} Drag to select, tap to place the cursor.`}
          onLayout={(e) => {
            setWidth(e.nativeEvent.layout.width);
            w.set(e.nativeEvent.layout.width);
          }}
          style={{ height, justifyContent: 'center', overflow: 'hidden' }}
        >
          <View style={[StyleSheet.absoluteFill, { justifyContent: 'center' }]} pointerEvents="none">
            <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border }} />
          </View>
          <Bars key={versionOf(clip)} values={values} height={height} color={ink} intro={intro} />
          {/* Selection: brightened region with two grab handles. Animated width is fine here: absolute and out of flow. */}
          <Animated.View pointerEvents="none" style={[s.sel, overlay]}>
            <View style={[s.edge, { left: -1 }]}>
              <View style={[s.knob, { top: 0 }]} />
            </View>
            <View style={[s.edge, { right: -1 }]}>
              <View style={[s.knob, { bottom: 0 }]} />
            </View>
          </Animated.View>
          {width > 0 && cursor >= view.start && cursor <= view.end ? <View pointerEvents="none" style={[s.cursor, { left: cursorX - 1 }]} /> : null}
          <Animated.View pointerEvents="none" style={[s.head, head]} />
        </View>
      </GestureDetector>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }} {...hidden}>
        {[view.start, view.start + span / 2, view.end].map((f, i) => (
          <Text key={i} style={s.tick}>
            {time(f / clip.rate)}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** Whole clip in miniature with the visible window boxed. Drag the box (or tap) to move around while zoomed. */
export function Overview({ clip, seed, view, onView }: { clip: Clip; seed: string; view: Range; onView: (start: number) => void }) {
  const [width, setWidth] = useState(0);
  const total = Math.max(1, frames(clip));
  const values = useMemo(() => (width ? peaks(clip, 0, total, Math.max(1, Math.floor(width / 2))) : new Float32Array(0)), [clip, total, width]);
  const w = useSharedValue(0);
  const left = useSharedValue(view.start / total);
  const size = (view.end - view.start) / total;
  const grab = useSharedValue(0);

  useEffect(() => {
    left.set(view.start / total);
  }, [view.start, total, left]);

  const pan = usePanGesture({
    minDistance: 0,
    onBegin: (e) => {
      'worklet';
      const x = e.x / Math.max(1, w.get());
      // Grab where the finger landed inside the box; outside it, the box jumps to centre on the finger.
      grab.set(x >= left.get() && x <= left.get() + size ? x - left.get() : size / 2);
      left.set(Math.min(1 - size, Math.max(0, x - grab.get())));
    },
    onUpdate: (e) => {
      'worklet';
      left.set(Math.min(1 - size, Math.max(0, e.x / Math.max(1, w.get()) - grab.get())));
    },
    onFinalize: () => {
      'worklet';
      scheduleOnRN(onView, Math.round(left.get() * total));
    },
  });
  const box = useAnimatedStyle(() => ({ transform: [{ translateX: left.get() * w.get() }] }));
  const ink = tint(seed).ink;

  return (
    <GestureDetector gesture={pan}>
      <View
        accessible
        accessibilityLabel="Overview of the whole clip. Drag to move the zoomed view."
        onLayout={(e) => {
          setWidth(e.nativeEvent.layout.width);
          w.set(e.nativeEvent.layout.width);
        }}
        style={{ height: 32, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: 2, overflow: 'hidden' }}
      >
        {Array.from(values, (v, i) => (
          <View key={i} style={{ width: 1, marginRight: 1, height: Math.max(1, Math.sqrt(v) * 28), backgroundColor: ink, opacity: 0.6 }} {...hidden} />
        ))}
        <Animated.View pointerEvents="none" style={[s.box, { width: `${Math.max(2, size * 100)}%` }, box]} />
      </View>
    </GestureDetector>
  );
}

const s = StyleSheet.create({
  sel: { position: 'absolute', top: 0, bottom: 0, left: 0, backgroundColor: 'rgba(242,239,232,0.13)' },
  edge: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: colors.text },
  knob: { position: 'absolute', left: -6, width: 14, height: 14, borderRadius: 7, backgroundColor: colors.text },
  cursor: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: colors.textDim },
  head: { position: 'absolute', top: 0, bottom: 0, left: 0, width: 2, backgroundColor: colors.warn },
  tick: { color: colors.textFaint, fontSize: 11, fontVariant: ['tabular-nums'], paddingHorizontal: space.xs },
  box: { position: 'absolute', top: 0, bottom: 0, left: 0, borderWidth: 1.5, borderColor: colors.text, backgroundColor: 'rgba(242,239,232,0.08)', borderRadius: 2 },
});
