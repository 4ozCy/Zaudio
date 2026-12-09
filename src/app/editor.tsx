import * as Haptics from 'expo-haptics';
import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as engine from '../audio/engine.ts';
import { EFFECTS } from '../core/catalog.ts';
import { duration, empty, frames, insert, remove, silence, slice, type Range } from '../core/clip.ts';
import { time } from '../core/format.ts';
import { Button, Icon, Message, PressableScale, footer, panel, text, type IconName } from '../components/ui.tsx';
import { Odometer, Record } from '../components/vfx.tsx';
import { Overview, Waveform } from '../components/waveform.tsx';
import { enterUp } from '../motion.ts';
import { commit, getState, patchProject, redo, setState, undo, useSession, type Project } from '../session.ts';
import { colors, fonts, radius, space, tint } from '../theme.ts';

export default function Editor() {
  const project = useSession((s) => s.project);
  if (!project) return <Message icon="graphic-eq" title="Nothing open" body="Open a file or record something first." action={<Button label="Go home" onPress={() => router.replace('/')} />} />;
  return <Body project={project} />;
}

function Body({ project }: { project: Project }) {
  const insets = useSafeAreaInsets();
  const clipboard = useSession((s) => s.clipboard);
  const clip = project.history.present;
  const total = frames(clip);
  const { selection, cursor, view } = project;
  // Playback belongs to one clip version: after an edit it reads as stopped without an extra render.
  const [playingFor, setPlayingFor] = useState<object | null>(null);
  const playing = playingFor === clip;
  const setPlaying = (on: boolean) => setPlayingFor(on ? clip : null);
  const [loop, setLoop] = useState(false);
  const [introFor, setIntroFor] = useState(project.id);
  const playhead = useSharedValue(-1);

  // Intro grows the bars once per opened file, not after every edit.
  useEffect(() => {
    const id = setTimeout(() => setIntroFor(-1), 1200);
    return () => clearTimeout(id);
  }, [project.id]);

  // Any edit or leaving the screen stops playback.
  useEffect(() => {
    engine.stop();
  }, [clip]);
  useEffect(() => () => engine.stop(), []);

  // Playhead follows the audio clock. Writes a shared value only; React doesn't re-render per frame.
  useEffect(() => {
    if (!playing) {
      playhead.set(-1);
      return;
    }
    let raf = 0;
    const tick = () => {
      playhead.set(engine.position() ?? -1);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, playhead]);

  async function togglePlay() {
    if (playing) {
      engine.stop();
      setPlaying(false);
      return;
    }
    const from = selection ? selection.start : cursor >= total - 1 ? 0 : cursor;
    const to = selection ? selection.end : total;
    try {
      await engine.play(clip, from, to, loop, () => setPlaying(false));
      setPlaying(true);
    } catch {
      setPlaying(false);
    }
  }

  // --- view / zoom ---
  const len = view.end - view.start;
  const minLen = Math.min(total, Math.max(256, Math.round(clip.rate * 0.02)));
  const setView = (start: number, length: number) => {
    const l = Math.max(minLen, Math.min(total, Math.round(length)));
    const s0 = Math.max(0, Math.min(total - l, Math.round(start)));
    patchProject({ view: { start: s0, end: s0 + l } });
  };
  const focus = selection ? (selection.start + selection.end) / 2 : cursor >= view.start && cursor <= view.end ? cursor : view.start + len / 2;
  const zoom = (k: number) => setView(focus - (len * k) / 2, len * k);

  // --- edits ---
  const sel = selection && selection.end > selection.start ? selection : null;
  const edit = (fn: () => void) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    fn();
  };
  const TOOLS: { label: string; icon: IconName; enabled: boolean; run: () => void }[] = [
    { label: 'Overlay', icon: 'layers', enabled: true, run: () => router.push('/overlay') },
    { label: 'Cut', icon: 'content-cut', enabled: !!sel, run: () => sel && (setState({ clipboard: slice(clip, sel) }), commit(remove(clip, sel), { selection: null, cursor: sel.start })) },
    { label: 'Copy', icon: 'content-copy', enabled: !!sel, run: () => sel && setState({ clipboard: slice(clip, sel) }) },
    {
      label: 'Paste',
      icon: 'content-paste',
      enabled: !!clipboard,
      run: () => {
        const cb = getState().clipboard;
        if (!cb) return;
        const at = sel ? sel.start : cursor;
        const base = sel ? remove(clip, sel) : clip;
        const out = insert(base, at, cb);
        const added = frames(out) - frames(base);
        commit(out, { selection: { start: at, end: at + added } });
      },
    },
    { label: 'Delete', icon: 'backspace', enabled: !!sel, run: () => sel && commit(remove(clip, sel), { selection: null, cursor: sel.start }) },
    { label: 'Trim', icon: 'crop', enabled: !!sel, run: () => sel && commit(slice(clip, sel), { selection: null, cursor: 0, view: { start: 0, end: sel.end - sel.start } }) },
    { label: 'Silence', icon: 'volume-off', enabled: !!sel, run: () => sel && commit(silence(clip, sel)) },
    { label: 'Duplicate', icon: 'library-add', enabled: !!sel, run: () => sel && commit(insert(clip, sel.end, slice(clip, sel)), { selection: { start: sel.end, end: sel.end + sel.end - sel.start } }) },
    { label: '+1 s gap', icon: 'space-bar', enabled: true, run: () => commit(insert(clip, sel ? sel.start : cursor, empty(clip.rate, clip.channels.length, clip.rate)), { selection: null }) },
  ];

  const onSelect = (r: Range | null) => patchProject({ selection: r, cursor: r ? r.start : cursor });
  const onCursor = (f: number) => patchProject({ cursor: f, selection: null });
  const canUndo = project.history.past.length > 0;
  const canRedo = project.history.future.length > 0;

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          title: project.name.toUpperCase(),
          headerRight: () => (
            <View style={{ flexDirection: 'row' }}>
              <Pressable accessibilityRole="button" accessibilityLabel="Undo" accessibilityState={{ disabled: !canUndo }} disabled={!canUndo} onPress={undo} style={s.headerBtn}>
                <Icon name="undo" color={canUndo ? colors.text : colors.textFaint} />
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Redo" accessibilityState={{ disabled: !canRedo }} disabled={!canRedo} onPress={redo} style={s.headerBtn}>
                <Icon name="redo" color={canRedo ? colors.text : colors.textFaint} />
              </Pressable>
            </View>
          ),
        }}
      />

      <View style={{ paddingHorizontal: space.lg, gap: space.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.lg }}>
          <View style={{ flex: 1 }}>
            <Text style={text.label}>Length</Text>
            <Odometer value={time(duration(clip))} style={s.big} />
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={s.meta}>{(clip.rate / 1000).toFixed(clip.rate % 1000 ? 1 : 0)} kHz</Text>
            <Text style={s.meta}>{clip.channels.length === 1 ? 'Mono' : clip.channels.length === 2 ? 'Stereo' : `${clip.channels.length} channels`}</Text>
          </View>
        </View>

        <Waveform clip={clip} seed={project.name} view={view} selection={sel} cursor={cursor} playhead={playhead} intro={introFor === project.id} onSelect={onSelect} onCursor={onCursor} />
        {len < total ? <Overview clip={clip} seed={project.name} view={view} onView={(start) => setView(start, len)} /> : null}

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <PressableScale accessibilityRole="button" accessibilityLabel={playing ? 'Stop' : sel ? 'Play selection' : 'Play'} onPress={togglePlay} style={s.play} scale={0.92}>
            <Icon name={playing ? 'stop' : 'play-arrow'} size={30} color={colors.accentText} />
          </PressableScale>
          <Tool icon="repeat" label="Loop" active={loop} onPress={() => setLoop((l) => !l)} />
          <View style={{ flex: 1 }} />
          <Tool icon="zoom-out" label="Zoom out" onPress={() => zoom(2)} disabled={len >= total} />
          <Tool icon="zoom-in" label="Zoom in" onPress={() => zoom(0.5)} disabled={len <= minLen} />
          <Tool icon="fit-screen" label="Fit" onPress={() => setView(0, total)} disabled={len >= total} />
          <View style={{ marginLeft: space.xs }}>
            <Record size={40} seed={project.name} spinning={playing} />
          </View>
        </View>

        <View style={s.selRow}>
          <Text style={[s.meta, { flex: 1 }]} numberOfLines={1}>
            {sel ? `${time(sel.start / clip.rate, true)} – ${time(sel.end / clip.rate, true)} · ${((sel.end - sel.start) / clip.rate).toFixed(2)} s` : `Cursor ${time(cursor / clip.rate, true)} · drag the wave to select`}
          </Text>
          <Pressable accessibilityRole="button" onPress={() => patchProject({ selection: { start: 0, end: total } })} hitSlop={8} style={s.link}>
            <Text style={s.linkText}>All</Text>
          </Pressable>
          {sel ? (
            <>
              <Pressable accessibilityRole="button" accessibilityLabel="Zoom to selection" onPress={() => setView(sel.start - (sel.end - sel.start) * 0.05, (sel.end - sel.start) * 1.1)} hitSlop={8} style={s.link}>
                <Text style={s.linkText}>Zoom</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Clear selection" onPress={() => patchProject({ selection: null })} hitSlop={8} style={s.link}>
                <Text style={s.linkText}>None</Text>
              </Pressable>
            </>
          ) : null}
        </View>
      </View>

      <ScrollView contentContainerStyle={{ paddingTop: space.md, paddingBottom: insets.bottom + 120, gap: space.lg }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.sm }}>
          {TOOLS.map((t, i) => (
            <Animated.View key={t.label} entering={enterUp(100 + i * 35)}>
              <PressableScale accessibilityRole="button" accessibilityLabel={t.label} accessibilityState={{ disabled: !t.enabled }} disabled={!t.enabled} onPress={() => edit(t.run)} style={s.toolCard}>
                <Icon name={t.icon} size={22} />
                <Text style={s.toolText}>{t.label}</Text>
              </PressableScale>
            </Animated.View>
          ))}
        </ScrollView>

        <View style={{ paddingHorizontal: space.lg, gap: space.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <Text style={text.h2}>Effects</Text>
            <Text style={s.meta}>{sel ? 'on the selection' : 'on the whole clip'}</Text>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {EFFECTS.map((e, i) => (
              <Animated.View key={e.id} entering={enterUp(200 + Math.min(i, 10) * 30)} style={{ width: '48.5%' }}>
                <PressableScale accessibilityRole="button" accessibilityLabel={`${e.name}. ${e.blurb}`} onPress={() => router.push({ pathname: '/effect', params: { id: e.id } })} style={s.fx}>
                  <Icon name={e.icon as IconName} size={20} color={tint(e.name).ink} />
                  <Text style={s.fxName} numberOfLines={1}>
                    {e.name}
                  </Text>
                </PressableScale>
              </Animated.View>
            ))}
          </View>
        </View>
      </ScrollView>

      <View style={[footer, { paddingBottom: insets.bottom + space.lg }]}>
        <Button label="Export" icon="ios-share" onPress={() => router.push('/export')} />
      </View>
    </View>
  );
}

function Tool({ icon, label, onPress, active, disabled }: { icon: IconName; label: string; onPress: () => void; active?: boolean; disabled?: boolean }) {
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled, selected: !!active }} disabled={disabled} onPress={onPress} style={[s.tool, active && { backgroundColor: colors.text }]}>
      <Icon name={icon} size={22} color={active ? colors.accentText : colors.text} />
    </PressableScale>
  );
}

const s = StyleSheet.create({
  big: { color: colors.text, fontFamily: fonts.display, fontSize: 44, lineHeight: 48, fontVariant: ['tabular-nums'] },
  meta: { color: colors.textFaint, fontSize: 13, fontVariant: ['tabular-nums'] },
  headerBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  play: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center' },
  tool: { width: 44, height: 44, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  selRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 32 },
  link: { minHeight: 32, justifyContent: 'center' },
  linkText: { color: colors.text, fontSize: 13, fontWeight: '700', textDecorationLine: 'underline' },
  toolCard: { ...panel, width: 78, height: 72, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', gap: 6 },
  toolText: { color: colors.text, fontSize: 12, fontWeight: '600' },
  fx: { ...panel, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 52, paddingHorizontal: space.md, borderRadius: radius.md },
  fxName: { flex: 1, color: colors.text, fontFamily: fonts.displayBold, fontSize: 18, textTransform: 'uppercase' },
});
