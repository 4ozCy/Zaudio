// Overlay: lay a second sound on top of the open clip. Slide it along the timeline (or snap it to the
// front, middle or back), set both volumes, preview, then mix it in as one undoable edit.
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedReaction, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import * as engine from '../audio/engine.ts';
import { pickAudio } from '../audio/files.ts';
import type { Param } from '../core/catalog.ts';
import { conform, frames, mix, peaks, type Clip } from '../core/clip.ts';
import { dbToGain } from '../core/effects.ts';
import { time, titleOf } from '../core/format.ts';
import { Slider } from '../components/slider.tsx';
import { Button, Icon, Message, PressableScale, StatusPanel, footer, panel, text } from '../components/ui.tsx';
import { Record, Reveal } from '../components/vfx.tsx';
import { Bars } from '../components/waveform.tsx';
import { enterUp, popIn, SPRING } from '../motion.ts';
import { commit, useSession } from '../session.ts';
import { colors, fonts, radius, space, tint } from '../theme.ts';

const TOP_DB: Param = { key: 'top', label: 'Overlay volume', min: -24, max: 12, step: 0.5, value: 0, unit: 'dB' };
const BASE_DB: Param = { key: 'base', label: 'Main volume', min: -24, max: 6, step: 0.5, value: 0, unit: 'dB' };
const LANE = 64;
const MAGNET = 14;
const SPOTS = [
  { label: 'Front', at: 0 },
  { label: 'Middle', at: 0.5 },
  { label: 'Back', at: 1 },
] as const;

type Layer = { name: string; clip: Clip };

export default function Overlay() {
  const insets = useSafeAreaInsets();
  const project = useSession((s) => s.project);
  const [layer, setLayer] = useState<Layer | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Where the overlay starts, as a fraction of the room it has to slide (0 front, 1 back).
  const [pos, setPos] = useState(0);
  const [topDb, setTopDb] = useState(TOP_DB.value);
  const [baseDb, setBaseDb] = useState(BASE_DB.value);
  const [previewing, setPreviewing] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => () => engine.stop(), []);

  if (!project) return <Message title="Nothing open" action={<Button label="Go home" onPress={() => router.replace('/')} />} />;
  const base = project.history.present;

  async function choose() {
    setError(null);
    engine.stop();
    setPreviewing(false);
    try {
      const f = await pickAudio();
      if (!f) return;
      setLoading(f.name);
      const clip = conform(await engine.decodeFile(f.uri), base.rate, base.channels.length);
      setLayer({ name: titleOf(f.name), clip });
      setPos(0);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That file couldn’t be opened.');
    } finally {
      setLoading(null);
    }
  }

  const room = layer ? Math.max(0, frames(base) - frames(layer.clip)) : 0;
  const at = Math.round(pos * room);
  const mixed = () => mix(base, layer!.clip, at, dbToGain(baseDb), dbToGain(topDb));

  async function preview() {
    if (previewing) {
      engine.stop();
      setPreviewing(false);
      return;
    }
    if (!layer) return;
    try {
      const out = mixed();
      // Up to 15 s from where the overlay comes in.
      await engine.play(out, at, Math.min(frames(out), at + Math.min(frames(layer.clip), out.rate * 15)), false, () => setPreviewing(false));
      setPreviewing(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Preview failed.');
    }
  }

  function apply() {
    if (!layer) return;
    engine.stop();
    setBusy(true);
    // Let the busy state paint before mixing blocks the JS thread.
    setTimeout(() => {
      try {
        commit(mixed(), { selection: { start: at, end: at + frames(layer.clip) } });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        router.back();
      } catch (e) {
        setBusy(false);
        setError(e instanceof Error ? e.message : 'Mixing failed.');
      }
    }, 40);
  }

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: insets.bottom + 120, gap: space.lg }}>
        <Reveal style={text.h1}>Lay a sound on top</Reveal>
        <Text style={text.body}>Pick a second file, slide it to where it should come in, and balance the two. It mixes into {project.name} as one edit you can undo.</Text>

        {loading ? <Message loading title="Opening" body={loading} /> : null}
        {error ? (
          <StatusPanel tone="error" title="That didn’t work">
            <Text style={text.body} selectable>
              {error}
            </Text>
          </StatusPanel>
        ) : null}

        {!layer && !loading ? (
          <Animated.View entering={enterUp(300)}>
            <PressableScale accessibilityRole="button" accessibilityLabel="Pick a sound to lay on top" onPress={choose} style={s.drop}>
              <Animated.View style={s.dropIcon}>
                <Icon name="library-add" size={30} />
              </Animated.View>
              <Text style={text.h2}>Pick a sound</Text>
              <Text style={text.small}>Music, a voice line, an effect. Any file ZAudio can open.</Text>
            </PressableScale>
          </Animated.View>
        ) : null}

        {layer ? (
          <>
            <Timeline key={layer.name + frames(layer.clip)} base={base} layer={layer} seed={project.name} pos={pos} onPos={setPos} />
            <Text style={[text.label, { textAlign: 'center' }]} accessibilityLiveRegion="polite">
              Comes in at {time(at / base.rate)} · plays {time(frames(layer.clip) / base.rate)}
              {frames(layer.clip) > frames(base) ? ' · longer than the clip, so the clip grows' : ''}
            </Text>
            <Slider param={TOP_DB} value={topDb} onChange={setTopDb} />
            <Slider param={BASE_DB} value={baseDb} onChange={setBaseDb} />
            <Pressable accessibilityRole="button" onPress={choose} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={[text.small, { color: colors.textDim, textDecorationLine: 'underline' }]}>Use a different sound</Text>
            </Pressable>
          </>
        ) : null}
      </ScrollView>

      {layer ? (
        <Animated.View entering={enterUp(150)} style={[footer, { paddingBottom: insets.bottom + space.lg, flexDirection: 'row', alignItems: 'center', gap: space.sm }]}>
          <Record size={52} seed={layer.name} spinning={previewing} />
          <View style={{ flex: 1 }}>
            <Button label={previewing ? 'Stop' : 'Preview'} icon={previewing ? 'stop' : 'play-arrow'} kind="secondary" onPress={preview} disabled={busy} />
          </View>
          <View style={{ flex: 1 }}>
            <Button label="Mix in" icon="layers" onPress={apply} busy={busy} />
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

/**
 * Two lanes: the open clip on top, the overlay as a block below. Dragging the block runs on the UI thread,
 * catches magnetically at front, middle and back (one tick each), and tells React the final spot on release.
 */
function Timeline({ base, layer, seed, pos, onPos }: { base: Clip; layer: Layer; seed: string; pos: number; onPos: (p: number) => void }) {
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const span = Math.max(frames(base), frames(layer.clip));
  const blockW = width * (frames(layer.clip) / span);
  const maxX = Math.max(0, width - blockW);

  const baseBars = useMemo(() => (width ? peaks(base, 0, frames(base), Math.max(1, Math.floor((width * (frames(base) / span)) / 3))) : new Float32Array(0)), [base, width, span]);
  const topBars = useMemo(() => (blockW > 6 ? peaks(layer.clip, 0, frames(layer.clip), Math.max(1, Math.floor((blockW - 12) / 3))) : new Float32Array(0)), [layer.clip, blockW]);

  const x = useSharedValue(0);
  const room = useSharedValue(0);
  const startX = useSharedValue(0);
  const lifted = useSharedValue(0);
  const velocity = useSharedValue(0);

  useEffect(() => {
    room.set(maxX);
    x.set(withSpring(pos * maxX, SPRING.snapBack));
  }, [maxX, pos, room, x]);

  const tick = () => Haptics.selectionAsync();
  const done = (p: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onPos(p);
  };

  // One tick when the block catches a magnet spot, never per frame.
  useAnimatedReaction(
    () => {
      const r = room.get();
      if (r <= 0 || lifted.get() < 0.5) return -1;
      for (let i = 0; i < SPOTS.length; i++) if (Math.abs(x.get() - SPOTS[i].at * r) < 0.5) return i;
      return -1;
    },
    (spot, prev) => {
      if (spot >= 0 && spot !== prev) scheduleOnRN(tick);
    },
  );

  const pan = usePanGesture({
    enabled: maxX > 0,
    minDistance: 2,
    onBegin: () => {
      'worklet';
      startX.set(x.get());
      velocity.set(0);
      lifted.set(withSpring(1, { duration: 220, dampingRatio: 0.7 }));
    },
    onUpdate: (e) => {
      'worklet';
      const r = room.get();
      let nx = Math.min(r, Math.max(0, startX.get() + e.translationX));
      for (const sp of SPOTS) if (Math.abs(nx - sp.at * r) < MAGNET) nx = sp.at * r;
      x.set(nx);
      velocity.set(e.velocityX);
    },
    onFinalize: () => {
      'worklet';
      lifted.set(withSpring(0, { duration: 300, dampingRatio: 0.8 }));
      const r = room.get();
      if (r <= 0) return;
      // Coast a little with the flick's velocity, then settle.
      const target = Math.min(r, Math.max(0, x.get() + velocity.get() * 0.08));
      x.set(withSpring(target, { ...SPRING.snapBack, velocity: velocity.get() }));
      scheduleOnRN(done, target / r);
    },
  });

  const block = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }, { translateY: -lifted.get() * 6 }, { scale: 1 + lifted.get() * 0.04 }],
    boxShadow: `0 ${4 + lifted.get() * 10}px ${8 + lifted.get() * 18}px rgba(0,0,0,${0.35 + lifted.get() * 0.25})`,
  }));
  // The stretch of the main clip the overlay covers, lit in the overlay's colour.
  const shade = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }], opacity: 0.25 + lifted.get() * 0.25 }));
  const guide = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }], opacity: lifted.get() }));

  const t = tint(layer.name);
  const nearest = maxX > 0 ? SPOTS.reduce((best, sp) => (Math.abs(sp.at - pos) < Math.abs(best.at - pos) ? sp : best)) : null;

  return (
    <View style={{ gap: space.md }}>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ gap: space.sm }}>
        <View style={s.lane} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {width ? <Bars values={baseBars} height={LANE - 8} color={tint(seed).ink} intro={false} /> : null}
          {width ? <Animated.View pointerEvents="none" style={[s.shade, { width: blockW, backgroundColor: t.ink }, shade]} /> : null}
        </View>
        <GestureDetector gesture={pan}>
          <View style={{ height: LANE + 12, justifyContent: 'center' }}>
            {width ? (
              <Animated.View
                entering={reduced ? undefined : popIn}
                accessible
                accessibilityRole="adjustable"
                accessibilityLabel={`${layer.name}, overlay. Drag sideways to move it.`}
                style={[s.block, { width: Math.max(28, blockW), backgroundColor: t.bg }, block]}
              >
                <Bars values={topBars} height={LANE - 22} color={t.fg} intro={!reduced} />
                <Text style={[s.blockName, { color: t.fg }]} numberOfLines={1}>
                  {layer.name}
                </Text>
              </Animated.View>
            ) : null}
          </View>
        </GestureDetector>
        {/* A guide line drops from the block's front edge through the main lane while you drag. */}
        {width ? <Animated.View pointerEvents="none" style={[s.guide, { height: LANE * 2 + 20 }, guide]} /> : null}
      </View>

      <View style={s.spots} accessibilityRole="radiogroup">
        {SPOTS.map((sp) => {
          const on = nearest?.label === sp.label && Math.abs(sp.at - pos) < 0.02;
          return (
            <View key={sp.label} style={{ flex: 1 }}>
            <PressableScale
              accessibilityRole="radio"
              accessibilityState={{ selected: on, disabled: maxX <= 0 }}
              disabled={maxX <= 0}
              onPress={() => {
                Haptics.selectionAsync();
                onPos(sp.at);
              }}
              style={[s.spot, on && { backgroundColor: colors.text, borderColor: colors.text }]}
            >
              <Text style={[s.spotText, on && { color: colors.accentText }]}>{sp.label}</Text>
            </PressableScale>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  drop: { ...panel, borderRadius: radius.lg, borderStyle: 'dashed', borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: 'center', padding: space.xl, gap: space.sm },
  dropIcon: { width: 64, height: 64, borderRadius: 32, borderWidth: 1, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center', marginBottom: space.sm },
  lane: { height: LANE, justifyContent: 'center', backgroundColor: colors.surface, borderRadius: radius.sm, overflow: 'hidden' },
  shade: { position: 'absolute', top: 0, bottom: 0, left: 0 },
  block: { position: 'absolute', left: 0, height: LANE, borderRadius: radius.md, paddingHorizontal: 6, justifyContent: 'center', overflow: 'hidden' },
  blockName: { position: 'absolute', left: 8, bottom: 3, right: 8, fontFamily: fonts.displayBold, fontSize: 13, textTransform: 'uppercase' },
  guide: { position: 'absolute', top: 0, left: 0, width: 2, backgroundColor: colors.warn },
  spots: { flexDirection: 'row', gap: space.sm },
  spot: { minHeight: 44, borderRadius: radius.sm, borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  spotText: { color: colors.text, fontFamily: fonts.displayBold, fontSize: 18, textTransform: 'uppercase' },
});
