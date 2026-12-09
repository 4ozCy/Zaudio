// Effect setting slider. The thumb follows the finger on the UI thread; React only hears about whole steps.
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedReaction, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { Param } from '../core/catalog.ts';
import { colors, fonts, space } from '../theme.ts';
import { text } from './ui.tsx';

const THUMB = 26;

const show = (v: number, p: Param) => `${v > 0 && p.unit === 'dB' ? '+' : ''}${Number(v.toFixed(p.step < 0.1 ? 2 : p.step < 1 ? 1 : 0))}${p.unit && p.unit !== '×' && p.unit !== ':1' ? ' ' : ''}${p.unit}`;

export function Slider({ param, value, onChange }: { param: Param; value: number; onChange: (v: number) => void }) {
  const { min, max, step } = param;
  const [width, setWidth] = useState(0);
  const w = useSharedValue(0);
  const t = useSharedValue((value - min) / (max - min));
  // The default value is a detent: one tick when the thumb passes it.
  const home = (param.value - min) / (max - min);

  useEffect(() => {
    t.set((value - min) / (max - min));
  }, [value, min, max, t]);

  const notify = (v: number, detent: boolean) => {
    if (detent) Haptics.selectionAsync();
    onChange(v);
  };

  useAnimatedReaction(
    () => Math.round((min + t.get() * (max - min)) / step) * step,
    (v, prev) => {
      if (prev === null || v === prev) return;
      const hv = Math.round(param.value / step) * step;
      scheduleOnRN(notify, Math.min(max, Math.max(min, v)), (prev < hv && v >= hv) || (prev > hv && v <= hv));
    },
  );

  const pan = usePanGesture({
    minDistance: 0,
    onBegin: (e) => {
      'worklet';
      if (w.get() > 0) t.set(Math.min(1, Math.max(0, (e.x - THUMB / 2) / w.get())));
    },
    onUpdate: (e) => {
      'worklet';
      if (w.get() > 0) t.set(Math.min(1, Math.max(0, (e.x - THUMB / 2) / w.get())));
    },
  });

  const fill = useAnimatedStyle(() => ({ transform: [{ scaleX: t.get() }] }));
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: t.get() * w.get() }] }));
  const range = max - min;

  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Text style={text.label}>{param.label}</Text>
        <Text style={{ color: colors.text, fontFamily: fonts.displayBold, fontSize: 22, fontVariant: ['tabular-nums'] }}>{show(value, param)}</Text>
      </View>
      <GestureDetector gesture={pan}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={param.label}
          accessibilityValue={{ text: show(value, param) }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => {
            const big = step * Math.max(1, Math.round(range / step / 20));
            onChange(Math.min(max, Math.max(min, value + (e.nativeEvent.actionName === 'increment' ? big : -big))));
          }}
          onLayout={(e) => {
            setWidth(e.nativeEvent.layout.width);
            w.set(Math.max(0, e.nativeEvent.layout.width - THUMB));
          }}
          style={{ height: 44, justifyContent: 'center' }}
        >
          <View style={{ marginHorizontal: THUMB / 2, height: 4, borderRadius: 2, backgroundColor: colors.surfaceStrong, overflow: 'hidden' }}>
            <Animated.View style={[{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '100%', backgroundColor: colors.text, transformOrigin: '0% 50%' }, fill]} />
          </View>
          {width > 0 ? <View style={{ position: 'absolute', left: THUMB / 2 + home * (width - THUMB) - 1, width: 2, height: 12, backgroundColor: colors.textFaint }} /> : null}
          <Animated.View style={[{ position: 'absolute', left: 0, width: THUMB, height: THUMB, borderRadius: THUMB / 2, backgroundColor: colors.text, boxShadow: '0 2px 8px rgba(0,0,0,0.5)' }, thumb]} />
        </View>
      </GestureDetector>
    </View>
  );
}
