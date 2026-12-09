// Files in and out: pick audio, keep exports in the app's folder, share them, or copy them to a folder the user picks.
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { exportName } from '../core/format.ts';

export type Picked = { uri: string; name: string };

/** Opens the system picker for one audio file. Null when the user backs out. */
export async function pickAudio(): Promise<Picked | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: ['audio/*', 'video/mp4'], copyToCacheDirectory: true, multiple: false });
  if (res.canceled || !res.assets[0]) return null;
  return { uri: res.assets[0].uri, name: res.assets[0].name };
}

const exportsDir = () => {
  const d = new Directory(Paths.document, 'exports');
  if (!d.exists) d.create({ intermediates: true });
  return d;
};

export type Saved = { uri: string; name: string; size: number; time: number };

export function listExports(): Saved[] {
  if (process.env.EXPO_OS === 'web') return [];
  return exportsDir()
    .list()
    .filter((f): f is File => f instanceof File && f.name.toLowerCase().endsWith('.wav'))
    .map((f) => ({ uri: f.uri, name: f.name, size: f.size, time: f.modificationTime ?? 0 }))
    .sort((a, b) => b.time - a.time);
}

export async function saveExport(name: string, bytes: Uint8Array): Promise<Saved> {
  const dir = exportsDir();
  const file = new File(dir, exportName(name, dir.list().map((f) => f.name)));
  file.create();
  await file.write(bytes);
  return { uri: file.uri, name: file.name, size: file.size, time: Date.now() };
}

export const deleteExport = (uri: string) => new File(uri).delete();

export async function share(uri: string) {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing isn’t available on this device.');
  await Sharing.shareAsync(uri, { mimeType: 'audio/wav', dialogTitle: 'Share audio' });
}

/** Copies a saved export into a folder the user picks (Downloads, Music...). False when they back out. */
export async function copyToFolder(saved: Saved): Promise<boolean> {
  let dir: Directory;
  try {
    dir = await Directory.pickDirectoryAsync();
  } catch {
    return false;
  }
  if (!dir) return false;
  const out = dir.createFile(saved.name, 'audio/wav');
  await out.write(await new File(saved.uri).bytes());
  return true;
}
