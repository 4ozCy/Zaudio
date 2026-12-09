import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MicDeniedError, record, type Recording } from '../audio/engine.ts';
import { frames } from '../core/clip.ts';
import { time } from '../core/format.ts';
import { Button, PressableScale, StatusPanel, footer, text } from '../components/ui.tsx';
import { Record } from '../components/vfx.tsx';
import { CSS_EASE_OUT } from '../motion.ts';
import { openClip } from '../session.ts';
import { colors, fonts, space } from '../theme.ts';

type Phase = 'idle' | 'recording' | 'paused' | 'saving';
const BLOCK_SEC = 0.05;
const HISTORY = 60;

export default function RecordScreen() {
  const insets = useSafeAreaInsets();
  const [phase, setPhase] = useState<Phase>('idle');
  const [levels, setLevels] = useState<number[]>([]);
  const [blocks, setBlocks] = useState(0);
  const [error, setError] = useState<{ text: string; settings: boolean } | null>(null);
  const rec = useRef<Recording | null>(null);

  // Leaving mid-take discards it rather than leaving the microphone open.
  useEffect(
    () => () => {
      rec.current?.stop().catch(() => {});
      rec.current = null;
    },
    [],
  );

  async function start() {
    setError(null);
    try {
      rec.current = await record((p) => {
        setLevels((l) => [...l.slice(-(HISTORY - 1)), p]);
        setBlocks((b) => b + 1);
      });
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      setPhase('recording');
    } catch (e) {
      setError({ text: e instanceof Error ? e.message : 'Recording couldn’t start.', settings: e instanceof MicDeniedError });
    }
  }

  async function toggle() {
    if (phase === 'idle') return start();
    if (!rec.current) return;
    if (phase === 'recording') {
      await rec.current.pause();
      setPhase('paused');
    } else if (phase === 'paused') {
      await rec.current.resume();
      setPhase('recording');
    }
  }

  async function finish() {
    const r = rec.current;
    if (!r) return;
    rec.current = null;
    setPhase('saving');
    try {
      const clip = await r.stop();
      if (frames(clip) < clip.rate * 0.1) throw new Error('The take was too short to edit. Record at least a moment of sound.');
      openClip(`Recording ${new Date().toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`, clip);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.replace('/editor');
    } catch (e) {
      setPhase('idle');
      setBlocks(0);
      setLevels([]);
      setError({ text: e instanceof Error ? e.message : 'The recording couldn’t be saved.', settings: false });
    }
  }

  async function discard() {
    const r = rec.current;
    rec.current = null;
    await r?.stop().catch(() => {});
    setPhase('idle');
    setBlocks(0);
    setLevels([]);
  }

  const live = phase === 'recording';
  const level = live ? (levels[levels.length - 1] ?? 0) : 0;
  const status = { idle: 'Ready', recording: 'Recording', paused: 'Paused', saving: 'Saving' }[phase];

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1, alignItems: 'center', paddingHorizontal: space.lg, gap: space.lg, paddingTop: space.lg }}>
        <View style={{ alignItems: 'center', justifyContent: 'center' }}>
          {/* The record pulses with the input level: a halo that grows with how loud you are. */}
          <Animated.View
            style={[
              s.halo,
              { opacity: live ? 0.25 + level * 0.6 : 0, transform: [{ scale: 1 + Math.min(1, level * 2) * 0.12 }], transitionProperty: ['transform', 'opacity'], transitionDuration: '90ms', transitionTimingFunction: CSS_EASE_OUT },
            ]}
          />
          <Record size={230} seed="record" spinning={live} />
        </View>

        <View style={{ alignItems: 'center' }} accessible accessibilityLabel={`${status}, ${time(blocks * BLOCK_SEC)}`} accessibilityLiveRegion="polite">
          <Text style={[text.label, { color: live ? colors.danger : colors.textFaint }]}>{status}</Text>
          <Text style={s.clock}>{time(blocks * BLOCK_SEC)}</Text>
        </View>

        <View style={s.meter} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {Array.from({ length: HISTORY }, (_, i) => {
            const v = levels[levels.length - HISTORY + i] ?? 0;
            return <View key={i} style={{ flex: 1, marginHorizontal: 1, height: Math.max(2, Math.sqrt(v) * 64), borderRadius: 1, backgroundColor: v > 0.98 ? colors.danger : colors.text, opacity: 0.35 + (i / HISTORY) * 0.65 }} />;
          })}
        </View>
        {levels.some((v) => v > 0.98) ? <Text style={[text.small, { color: colors.warn }]}>Clipping: move back from the mic or speak softer.</Text> : null}

        {error ? (
          <View style={{ alignSelf: 'stretch' }}>
            <StatusPanel tone="error" title="Can’t record">
              <Text style={text.body} selectable>
                {error.text}
              </Text>
              {error.settings ? <Button label="Open settings" kind="secondary" icon="settings" onPress={() => Linking.openSettings()} /> : null}
            </StatusPanel>
          </View>
        ) : null}
      </View>

      <View style={[footer, { paddingBottom: insets.bottom + space.lg, flexDirection: 'row', alignItems: 'center', gap: space.lg }]}>
        <View style={{ flex: 1 }}>{phase !== 'idle' ? <Button label="Discard" kind="secondary" onPress={discard} disabled={phase === 'saving'} /> : null}</View>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={phase === 'idle' ? 'Start recording' : live ? 'Pause' : 'Resume'}
          onPress={toggle}
          disabled={phase === 'saving'}
          scale={0.92}
          style={s.big}
        >
          <Animated.View style={[{ backgroundColor: colors.danger, transitionProperty: ['borderRadius', 'width', 'height'], transitionDuration: '200ms', transitionTimingFunction: CSS_EASE_OUT }, live ? { width: 28, height: 28, borderRadius: 4 } : { width: 56, height: 56, borderRadius: 28 }]} />
        </PressableScale>
        <View style={{ flex: 1 }}>{phase !== 'idle' ? <Button label="Done" onPress={finish} busy={phase === 'saving'} /> : null}</View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  halo: { position: 'absolute', width: 250, height: 250, borderRadius: 125, borderWidth: 6, borderColor: colors.danger },
  clock: { color: colors.text, fontFamily: fonts.display, fontSize: 72, lineHeight: 76, fontVariant: ['tabular-nums'] },
  meter: { alignSelf: 'stretch', height: 68, flexDirection: 'row', alignItems: 'center' },
  big: { width: 84, height: 84, borderRadius: 42, borderWidth: 4, borderColor: colors.text, alignItems: 'center', justifyContent: 'center' },
});
