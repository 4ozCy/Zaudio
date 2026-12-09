import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as engine from '../audio/engine.ts';
import { EFFECTS, defaults } from '../core/catalog.ts';
import { applyTo, frames, slice } from '../core/clip.ts';
import { time } from '../core/format.ts';
import { Slider } from '../components/slider.tsx';
import { Button, Icon, Message, StatusPanel, text, type IconName } from '../components/ui.tsx';
import { Reveal } from '../components/vfx.tsx';
import { commit, useSession } from '../session.ts';
import { colors, space, tint } from '../theme.ts';

export default function EffectSheet() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const effect = EFFECTS.find((e) => e.id === id);
  const project = useSession((s) => s.project);
  const [values, setValues] = useState(() => (effect ? defaults(effect) : {}));
  const [previewing, setPreviewing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => () => engine.stop(), []);

  if (!effect || !project) return <Message title="Nothing to apply" action={<Button label="Close" onPress={() => router.back()} />} />;

  const clip = project.history.present;
  const sel = project.selection && project.selection.end > project.selection.start ? project.selection : null;
  const range = sel ?? { start: 0, end: frames(clip) };

  async function preview() {
    if (previewing) {
      engine.stop();
      setPreviewing(false);
      return;
    }
    setError(null);
    try {
      // Preview at most the first 15 s of the range, so long clips start playing quickly.
      const part = slice(clip, { start: range.start, end: Math.min(range.end, range.start + clip.rate * 15) });
      const out = effect!.run(part, values);
      await engine.play(out, 0, frames(out), false, () => setPreviewing(false));
      setPreviewing(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Preview failed.');
    }
  }

  function apply() {
    engine.stop();
    setBusy(true);
    // Let the busy state paint before the work blocks the JS thread.
    setTimeout(() => {
      try {
        const out = applyTo(clip, range, (p) => effect!.run(p, values));
        const grew = frames(out) - frames(clip);
        commit(out, { selection: sel ? { start: sel.start, end: sel.end + grew } : null });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        router.back();
      } catch (e) {
        setBusy(false);
        setError(e instanceof Error ? e.message : 'The effect failed.');
      }
    }, 40);
  }

  const ink = tint(effect.name).ink;
  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, paddingTop: space.xl, paddingBottom: insets.bottom + space.lg, gap: space.lg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: ink, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={effect.icon as IconName} color={ink} />
        </View>
        <View style={{ flex: 1 }}>
          <Reveal style={text.h1}>{effect.name}</Reveal>
        </View>
      </View>
      <Text style={text.body}>{effect.blurb}</Text>
      <Text style={text.label}>{sel ? `Selection · ${time(sel.start / clip.rate)} → ${time(sel.end / clip.rate)}` : `Whole clip · ${time(frames(clip) / clip.rate)}`}</Text>

      {effect.params.map((p) => (
        <Slider key={p.key} param={p} value={values[p.key]} onChange={(v) => setValues((old) => ({ ...old, [p.key]: v }))} />
      ))}

      {error ? (
        <StatusPanel tone="error" title="That didn’t work">
          <Text style={text.body} selectable>
            {error}
          </Text>
        </StatusPanel>
      ) : null}

      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <View style={{ flex: 1 }}>
          <Button label={previewing ? 'Stop' : 'Preview'} icon={previewing ? 'stop' : 'play-arrow'} kind="secondary" onPress={preview} disabled={busy} />
        </View>
        <View style={{ flex: 1 }}>
          <Button label="Apply" icon="check" onPress={apply} busy={busy} />
        </View>
      </View>
      <Text style={[text.small, { color: colors.textFaint, textAlign: 'center' }]}>Undo puts it back.</Text>
    </ScrollView>
  );
}
