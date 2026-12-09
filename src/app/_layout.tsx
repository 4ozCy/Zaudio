import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useReducedMotion } from 'react-native-reanimated';
import { Screen } from '../components/vfx.tsx';
import { useSession } from '../session.ts';
import { colors, fonts } from '../theme.ts';

export default function RootLayout() {
  const reducedMotion = useReducedMotion();
  const [fontsLoaded, fontError] = useFonts({
    [fonts.display]: require('../../assets/fonts/BigShouldersDisplay-Black.ttf'),
    [fonts.displayBold]: require('../../assets/fonts/BigShouldersDisplay-Bold.ttf'),
  });

  // Fonts are local assets, so this is a frame or two. If loading fails, the system face takes over.
  if (!fontsLoaded && !fontError) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <StatusBar style="light" />
      <Stack
        screenLayout={({ children, route }) => <Page route={route.name}>{children}</Page>}
        screenOptions={{
          // The header floats over the page; Screen pads content below it.
          headerTransparent: true,
          headerStyle: { backgroundColor: 'transparent' },
          headerTintColor: colors.text,
          headerTitleStyle: { fontFamily: fonts.displayBold, fontSize: 22 },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.bg },
          // Layered slide on Android (iOS keeps its native push); reduced motion gets a plain fade.
          animation: reducedMotion ? 'fade' : 'ios_from_right',
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="record" options={{ title: 'RECORD' }} />
        <Stack.Screen name="editor" options={{ title: '' }} />
        <Stack.Screen
          name="effect"
          options={{
            presentation: 'formSheet',
            headerShown: false,
            sheetAllowedDetents: 'fitToContents',
            sheetGrabberVisible: true,
            sheetCornerRadius: 14,
            contentStyle: { backgroundColor: colors.bgRaised },
          }}
        />
        <Stack.Screen name="export" options={{ title: 'EXPORT' }} />
        <Stack.Screen name="overlay" options={{ title: 'OVERLAY' }} />
      </Stack>
    </GestureHandlerRootView>
  );
}

/** Editing screens glow in the open clip's colour; the sheet draws its own panel. */
function Page({ route, children }: { route: string; children: ReactNode }) {
  const name = useSession((s) => s.project?.name ?? null);
  if (route === 'effect') return <>{children}</>;
  return <Screen glow={route === 'editor' || route === 'export' || route === 'overlay' ? name : route === 'record' ? 'record' : null}>{children}</Screen>;
}
