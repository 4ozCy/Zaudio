# ZAudio

A free audio editor for Android. Open a file or record one, cut it, shape it with effects, and export a WAV. No ads, no account.

> **Heads-up:** ZAudio is vibe-coded. An AI wrote most of the code while a human steered it. The editing core has unit tests, but read the source before you trust it with audio you can't replace, and keep a copy of your originals.

## Features

**Open and record**
- Opens MP3, WAV, FLAC, OGG, Opus, M4A and AAC.
- Records from the microphone with a live level meter, pause and resume, and a clipping warning.
- Ships a demo riff, so you can try every tool before you pick a file.

**Edit**
- Drag across the waveform to select. Drag the handles to adjust. Tap to place the cursor.
- Zoom in, zoom out, fit, zoom to the selection, and drag the overview strip to move around.
- Cut, copy, paste, delete, trim to the selection, silence, duplicate, insert a one-second gap.
- Undo and redo.
- **Overlay:** lay a second sound on top. Drag it along the timeline or snap it to the front, middle or back, set both volumes, preview, then mix it in.
- Play the selection, or loop it.

**Effects** (on the selection, or on the whole clip when nothing is selected)
- Amplify, normalize, fade in, fade out
- Speed (tape-style: the pitch moves with it)
- Echo, distortion
- Bass, treble, a parametric EQ band, high-pass, low-pass
- Noise gate, compressor
- Remove vocals (stereo songs: cancels the centre-panned voice and keeps the bass; reverb and backing vocals stay, and hard-panned parts drop to about half)
- Reverse, invert, mono, swap left and right

You can preview an effect before you apply it.

**Export**
- WAV at 16-bit, 24-bit or 32-bit float, for the whole clip or the selection.
- Share the file, or copy it to a folder you pick (Music, Downloads...).
- Your exports stay listed on the home screen, where you can reopen, share or delete them.

## Install

Download the latest `zaudio.apk` from [Releases](../../releases) and open it on your phone. The first time, Android asks you to allow installs from your browser or file manager.

## Privacy

ZAudio makes no network requests and has no analytics. It uses the microphone only while you record. Files you open stay on your phone, and exports live in the app's own folder until you share or copy them.

## Limits

- Export writes WAV only. MP3 and AAC encoding aren't in yet.
- The app holds audio in memory. Very long files (an hour or more) can exhaust a low-memory phone. Undo history caps itself at about 200 MB.
- An open edit lives in memory. If Android closes the app in the background, the edit is gone, so export first.

## Building

Every push to `main` runs [`.github/workflows/release-apk.yml`](.github/workflows/release-apk.yml). The workflow runs the unit tests, builds the APK on GitHub's machine with `eas build --local`, and publishes it as a GitHub Release.

The workflow needs one repository secret, `EXPO_TOKEN`: an access token from your Expo account (expo.dev › Account settings › Access tokens). Add it under Settings › Secrets and variables › Actions.

## Development

```bash
npm install
npm test           # editing core: clips, effects, WAV, undo
npm run typecheck
npm run lint
npx expo start     # needs a development build: react-native-audio-api is native code
```

## Layout

```
src/app/         screens (Expo Router): home, record, editor, effect sheet, export
src/core/        pure TypeScript: clip edits, effects, WAV encoder/decoder, undo, formatting
src/audio/       the native side: decode, playback, recording, files
src/components/  waveform, slider, shared UI and motion
```

## Credits

- Audio engine: [react-native-audio-api](https://github.com/software-mansion/react-native-audio-api) by Software Mansion.
- Filters follow Robert Bristow-Johnson's Audio EQ Cookbook.
- Type: Big Shoulders Display (SIL Open Font License, see `assets/fonts/LICENSE.md`).
