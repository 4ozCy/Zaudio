import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { decodeFile } from '../audio/engine.ts';
import { deleteExport, listExports, pickAudio, share, type Saved } from '../audio/files.ts';
import { duration } from '../core/clip.ts';
import { demoClip } from '../core/demo.ts';
import { bytes, time, titleOf } from '../core/format.ts';
import { Button, Chip, Icon, Message, PressableScale, StatusPanel, panel, text } from '../components/ui.tsx';
import { Record, Reveal } from '../components/vfx.tsx';
import { enterUp, reflow } from '../motion.ts';
import { openClip, setState, useSession } from '../session.ts';
import { colors, fonts, radius, space, tint } from '../theme.ts';

const refreshExports = () => {
  try {
    setState({ exports: listExports() });
  } catch {
    // The folder is created on first save; a read failure just shows an empty list.
  }
};

export default function Home() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const project = useSession((s) => s.project);
  const saved = useSession((s) => s.exports);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Scrolling the page scratches the record.
  const turn = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    turn.set(e.contentOffset.y * 0.7);
  });

  useFocusEffect(useCallback(() => refreshExports(), []));

  async function open(uri: string, name: string) {
    setError(null);
    setBusy(name);
    try {
      openClip(titleOf(name), await decodeFile(uri));
      router.push('/editor');
    } catch (e) {
      setError(`${titleOf(name)} couldn’t be opened. ${e instanceof Error ? e.message : ''}`.trim());
    } finally {
      setBusy(null);
    }
  }

  async function pick() {
    try {
      const f = await pickAudio();
      if (f) await open(f.uri, f.name);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The file picker failed to open.');
    }
  }

  function remove(f: Saved) {
    Alert.alert('Delete export?', `${f.name} will be removed from ZAudio. Copies you shared or saved elsewhere stay.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          try {
            deleteExport(f.uri);
          } catch {
            setError(`${f.name} couldn’t be deleted.`);
          }
          refreshExports();
        },
      },
    ]);
  }

  const disc = Math.min(340, width * 0.82);

  return (
    <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} contentContainerStyle={{ paddingTop: insets.top + space.lg, paddingBottom: insets.bottom + space.xl * 2 }}>
      <View style={{ height: disc * 0.92, paddingHorizontal: space.lg }}>
        <View style={{ position: 'absolute', right: -disc * 0.38, top: -disc * 0.06 }}>
          <Record size={disc} seed="zaudio" spinning={!!busy} turn={turn} />
        </View>
        <Text style={[text.label, { color: colors.text }]}>ZAudio</Text>
        <View style={{ marginTop: space.lg, maxWidth: width * 0.62 }}>
          <Reveal style={s.hero}>Cut. Shape. Export.</Reveal>
        </View>
        <Animated.View entering={enterUp(500)} style={{ flexDirection: 'row', gap: space.sm, marginTop: space.lg, flexWrap: 'wrap', maxWidth: width * 0.6 }}>
          <Chip label="Free" />
          <Chip label="No ads" />
          <Chip label="Offline" />
        </Animated.View>
      </View>

      <View style={{ paddingHorizontal: space.lg, gap: space.md }}>
        {busy ? <Message loading title="Opening" body={busy} /> : null}
        {error ? (
          <StatusPanel tone="error" title="Couldn’t open that">
            <Text style={text.body} selectable>
              {error}
            </Text>
          </StatusPanel>
        ) : null}

        <Animated.View entering={enterUp(250)} style={{ gap: space.sm }}>
          <Button label="Open audio file" icon="folder-open" onPress={pick} disabled={!!busy} />
          <Button label="Record" icon="mic" kind="secondary" onPress={() => router.push('/record')} disabled={!!busy} />
          <Pressable accessibilityRole="button" onPress={() => (openClip('Demo riff', demoClip()), router.push('/editor'))} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={[text.small, { color: colors.textDim, textDecorationLine: 'underline' }]}>No file handy? Try the demo riff</Text>
          </Pressable>
          <Text style={[text.small, { textAlign: 'center' }]}>Opens MP3, WAV, FLAC, OGG, Opus, M4A and AAC.</Text>
        </Animated.View>

        {project ? (
          <Animated.View entering={enterUp(320)}>
            <PressableScale accessibilityRole="button" accessibilityLabel={`Continue editing ${project.name}`} onPress={() => router.push('/editor')} style={[s.continue, { borderLeftColor: tint(project.name).ink }]}>
              <Icon name="graphic-eq" size={22} color={tint(project.name).ink} />
              <View style={{ flex: 1 }}>
                <Text style={text.label}>Continue editing</Text>
                <Text style={s.rowTitle} numberOfLines={1}>
                  {project.name}
                </Text>
              </View>
              <Text style={s.meta}>{time(duration(project.history.present))}</Text>
              <Icon name="chevron-right" color={colors.textDim} />
            </PressableScale>
          </Animated.View>
        ) : null}

        <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: space.xl }}>
          <Text style={text.h2}>Your exports</Text>
          <Text style={s.meta}>{saved.length}</Text>
        </View>
        {saved.length === 0 ? (
          <Text style={text.small}>Files you export land here. You can share them, copy them to a folder, or open them again.</Text>
        ) : (
          <View style={[panel, { borderRadius: radius.md, overflow: 'hidden' }]}>
            {saved.map((f, i) => (
              <Animated.View key={f.uri} layout={reflow} entering={enterUp(Math.min(i, 8) * 40)} style={[s.row, i > 0 && s.rowRule]}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Open ${f.name}`} onPress={() => open(f.uri, f.name)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56 }}>
                  <View style={[s.dot, { backgroundColor: tint(titleOf(f.name)).bg }]}>
                    <Icon name="audiotrack" size={18} color={tint(titleOf(f.name)).fg} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.rowTitle} numberOfLines={1}>
                      {f.name}
                    </Text>
                    <Text style={s.meta}>
                      {bytes(f.size)} · {f.time ? new Date(f.time).toLocaleDateString() : ''}
                    </Text>
                  </View>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={`Share ${f.name}`} hitSlop={6} onPress={() => share(f.uri).catch((e) => setError(e.message))} style={s.iconBtn}>
                  <Icon name="share" size={20} color={colors.textDim} />
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${f.name}`} hitSlop={6} onPress={() => remove(f)} style={s.iconBtn}>
                  <Icon name="delete-outline" size={20} color={colors.textDim} />
                </Pressable>
              </Animated.View>
            ))}
          </View>
        )}
      </View>
    </Animated.ScrollView>
  );
}

const s = StyleSheet.create({
  hero: { color: colors.text, fontFamily: fonts.display, fontSize: 64, lineHeight: 62, textTransform: 'uppercase' },
  continue: { ...panel, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.md, borderLeftWidth: 3 },
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: space.md, paddingRight: space.xs },
  rowRule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  rowTitle: { color: colors.text, fontSize: 15, fontWeight: '600' },
  meta: { color: colors.textFaint, fontSize: 13, fontVariant: ['tabular-nums'] },
  dot: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
