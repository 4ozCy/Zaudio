import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { copyToFolder, listExports, saveExport, share, type Saved } from '../audio/files.ts';
import { frames, slice } from '../core/clip.ts';
import { bytes, time } from '../core/format.ts';
import { encodeWav, type BitDepth } from '../core/wav.ts';
import { Button, Field, Message, Segmented, Stat, StatusPanel, text } from '../components/ui.tsx';
import { Stage, type StageTone } from '../components/vfx.tsx';
import { enterUp, popIn } from '../motion.ts';
import { setState, useSession } from '../session.ts';
import { space } from '../theme.ts';

type Bits = '16' | '24' | '32';
const BITS: { value: Bits; label: string }[] = [
  { value: '16', label: '16-bit' },
  { value: '24', label: '24-bit' },
  { value: '32', label: '32 float' },
];

export default function Export() {
  const insets = useSafeAreaInsets();
  const project = useSession((s) => s.project);
  const [name, setName] = useState(project?.name ?? 'ZAudio export');
  const [bits, setBits] = useState<Bits>('16');
  const [scope, setScope] = useState<'all' | 'sel'>('all');
  const [tone, setTone] = useState<StageTone | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [note, setNote] = useState<string | null>(null);

  if (!project) return <Message title="Nothing to export" action={<Button label="Go home" onPress={() => router.replace('/')} />} />;

  const clip = project.history.present;
  const sel = project.selection && project.selection.end > project.selection.start ? project.selection : null;
  const part = scope === 'sel' && sel ? slice(clip, sel) : clip;
  const size = 44 + frames(part) * part.channels.length * (Number(bits) / 8);

  function save() {
    setNote(null);
    setTone('busy');
    // Let the turntable start before encoding blocks the JS thread.
    setTimeout(async () => {
      try {
        const file = await saveExport(name, encodeWav(part, Number(bits) as BitDepth));
        setSaved(file);
        setState({ exports: listExports() });
        setTone('success');
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch (e) {
        setTone('error');
        setNote(e instanceof Error ? e.message : 'The file couldn’t be written. Check free space and try again.');
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      }
    }, 60);
  }

  async function toFolder() {
    if (!saved) return;
    try {
      if (await copyToFolder(saved)) setNote(`Copied ${saved.name} to the folder you picked.`);
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Copying failed.');
    }
  }

  if (tone) {
    return (
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: insets.bottom + space.xl, gap: space.xl }}>
        <View style={{ marginTop: space.lg }}>
          <Stage tone={tone} progress={0.6} seed={project.name} word="Saved" size={220} />
        </View>
        {tone === 'busy' ? <Text style={[text.body, { textAlign: 'center' }]}>Writing {bytes(size)}…</Text> : null}
        {tone === 'success' && saved ? (
          <Animated.View entering={popIn} style={{ gap: space.sm }}>
            <Text style={[text.h2, { textAlign: 'center' }]} selectable>
              {saved.name}
            </Text>
            <Text style={[text.small, { textAlign: 'center' }]}>
              {bytes(saved.size)} · saved in ZAudio. Share it or copy it to a folder like Music or Downloads.
            </Text>
          </Animated.View>
        ) : null}
        {note ? (
          <StatusPanel tone={tone === 'error' ? 'error' : 'success'} title={tone === 'error' ? 'Export failed' : 'Copied'}>
            <Text style={text.body} selectable>
              {note}
            </Text>
          </StatusPanel>
        ) : null}
        {tone === 'success' && saved ? (
          <Animated.View entering={enterUp(700)} style={{ gap: space.sm }}>
            <Button label="Share" icon="share" onPress={() => share(saved.uri).catch((e) => setNote(e.message))} />
            <Button label="Save to folder" icon="create-new-folder" kind="secondary" onPress={toFolder} />
            <Button label="Keep editing" kind="secondary" onPress={() => router.back()} />
          </Animated.View>
        ) : null}
        {tone === 'error' ? <Button label="Try again" onPress={() => setTone(null)} /> : null}
      </ScrollView>
    );
  }

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, paddingBottom: insets.bottom + space.xl, gap: space.xl }}>
      <View style={{ gap: space.sm }}>
        <Text style={text.label}>File name</Text>
        <Field value={name} onChangeText={setName} placeholder="File name" />
      </View>
      {sel ? (
        <View style={{ gap: space.sm }}>
          <Text style={text.label}>What to export</Text>
          <Segmented
            options={[
              { value: 'all', label: 'Whole clip' },
              { value: 'sel', label: 'Selection' },
            ]}
            value={scope}
            onChange={setScope}
          />
        </View>
      ) : null}
      <View style={{ gap: space.sm }}>
        <Text style={text.label}>Quality (WAV)</Text>
        <Segmented options={BITS} value={bits} onChange={setBits} />
        <Text style={text.small}>16-bit plays everywhere. 24-bit and 32 float keep more detail for further editing, at a larger size.</Text>
      </View>
      <View style={{ flexDirection: 'row' }}>
        <Stat value={time(frames(part) / part.rate)} label="Length" />
        <Stat value={bytes(size)} label="File size" />
      </View>
      <Button label="Save WAV" icon="save-alt" onPress={save} disabled={!frames(part)} />
    </ScrollView>
  );
}
