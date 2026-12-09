// Motion with a job. The record turns while audio plays, records or renders, its tonearm tracks real
// progress, and a stamp lands on the outcome. Every piece is decorative: screens always say the same in words.
import { useHeaderHeight, useIsFocused } from 'expo-router/react-navigation';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { Keyframe, useAnimatedStyle, useReducedMotion, type SharedValue } from 'react-native-reanimated';
import { CSS_EASE_IN_OUT, CSS_EASE_OUT } from '../motion.ts';
import { bgAlpha, colors, fonts, radius, tint } from '../theme.ts';

const WEB = process.env.EXPO_OS === 'web';
const hidden = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;

/** CSS gradient that renders on native (New Architecture) and on web. */
export const gradient = (css: string): ViewStyle => (WEB ? ({ backgroundImage: css } as ViewStyle) : { experimental_backgroundImage: css });

/** Page behind every route: black, with an optional glow of the clip's colour bleeding down from the top. */
export function Screen({ children, glow }: { children: ReactNode; glow?: string | null }) {
  const headerHeight = useHeaderHeight();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, overflow: 'hidden' }}>
      {glow ? <Glow seed={glow} /> : null}
      <View style={{ flex: 1, paddingTop: headerHeight }}>{children}</View>
    </View>
  );
}

const DRIFT = {
  from: { transform: [{ scale: 1.3 }, { translateX: '-4%' }, { translateY: '-3%' }] },
  to: { transform: [{ scale: 1.45 }, { translateX: '4%' }, { translateY: '3%' }] },
};

/** The clip's colour, drifting slowly (Ken Burns) and fading into the page. */
function Glow({ seed }: { seed: string }) {
  const focused = useIsFocused();
  return (
    <View pointerEvents="none" style={s.backdrop} {...hidden}>
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          gradient(`radial-gradient(circle at 30% 20%, ${tint(seed).bg} 0%, ${tint(seed).soft} 45%, ${bgAlpha(0)} 75%)`),
          {
            animationName: DRIFT,
            animationDuration: '30s',
            animationIterationCount: 'infinite',
            animationDirection: 'alternate',
            animationTimingFunction: CSS_EASE_IN_OUT,
            animationPlayState: focused ? 'running' : 'paused',
          },
        ]}
      />
      <View style={[StyleSheet.absoluteFill, gradient(`linear-gradient(to bottom, ${bgAlpha(0)} 0%, ${bgAlpha(0.5)} 55%, ${colors.bg} 100%)`)]} />
    </View>
  );
}

const SPIN = { from: { transform: [{ rotate: '0deg' }] }, to: { transform: [{ rotate: '360deg' }] } };
const GROOVES = [0.94, 0.86, 0.79, 0.72, 0.65, 0.58, 0.5, 0.44];

/** Rotates its child by `turn` degrees on the UI thread. */
function Turn({ turn, children }: { turn: SharedValue<number>; children: ReactNode }) {
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get()}deg` }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

/**
 * A record: grooves, a label in the clip's colour, a spindle hole. The label turns at 33⅓ rpm (1.8 s a turn) while `spinning`.
 * `turn` (degrees, e.g. from the playhead) adds on top, so scrubbing scratches the record.
 */
export function Record({ size, seed, spinning, speed = 1.8, turn }: { size: number; seed: string; spinning: boolean; speed?: number; turn?: SharedValue<number> }) {
  const focused = useIsFocused();
  const reduced = useReducedMotion();
  const label = size * 0.38;
  const disc = (
    <Animated.View
      style={{
        width: label,
        height: label,
        borderRadius: label / 2,
        overflow: 'hidden',
        backgroundColor: tint(seed).bg,
        animationName: SPIN,
        animationDuration: `${speed}s`,
        animationIterationCount: 'infinite',
        animationTimingFunction: 'linear',
        animationPlayState: spinning && focused ? 'running' : 'paused',
      }}
    >
      <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
        <Text style={{ fontFamily: fonts.display, fontSize: label * 0.34, color: tint(seed).fg }} allowFontScaling={false}>
          Z
        </Text>
      </View>
      {/* A printed mark on the label, so the turning reads even on a plain label. */}
      <View style={{ position: 'absolute', top: label * 0.1, left: label / 2 - 1.5, width: 3, height: label * 0.2, backgroundColor: bgAlpha(0.6) }} />
    </Animated.View>
  );
  return (
    <View style={[s.record, { width: size, height: size, borderRadius: size / 2 }]} {...hidden}>
      {GROOVES.map((g) => (
        <View key={g} style={[s.groove, { width: size * g, height: size * g, borderRadius: (size * g) / 2 }]} />
      ))}
      {turn && !reduced ? <Turn turn={turn}>{disc}</Turn> : disc}
      <View style={{ position: 'absolute', width: size * 0.035, height: size * 0.035, borderRadius: size, backgroundColor: colors.bg }} />
      {/* The light stays put while the record turns under it. */}
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          gradient(
            'linear-gradient(135deg, rgba(255,255,255,0) 20%, rgba(255,255,255,0.08) 33%, rgba(255,255,255,0) 44%, rgba(255,255,255,0) 57%, rgba(255,255,255,0.05) 68%, rgba(255,255,255,0) 80%)',
          ),
        ]}
      />
    </View>
  );
}

export type StageTone = 'busy' | 'success' | 'warning' | 'error';
const STAMP: Record<Exclude<StageTone, 'busy'>, { word: string; color: string }> = {
  success: { word: 'Done', color: colors.success },
  warning: { word: 'Check', color: colors.warn },
  error: { word: 'Failed', color: colors.danger },
};
// The stamp lands at 60% of its 460 ms keyframes, after a 450 ms wait. Everything that reacts to the hit starts there.
const IMPACT_AT = 450 + Math.round(460 * 0.6);
const JOLT = {
  '0%': { transform: [{ translateY: 0 }, { scale: 1 }] },
  '30%': { transform: [{ translateY: 8 }, { scale: 0.965 }], animationTimingFunction: CSS_EASE_OUT },
  '100%': { transform: [{ translateY: 0 }, { scale: 1 }] },
};
const RING = { from: { opacity: 0.9, transform: [{ scale: 0.5 }] }, to: { opacity: 0, transform: [{ scale: 1.75 }] } };
const SHARDS = Array.from({ length: 12 }, (_, i) => ({ angle: (i / 12) * Math.PI * 2 + 0.26, reach: 0.55 + (i % 3) * 0.13, spin: 90 + ((i * 67) % 270), long: i % 2 === 0 }));
const STAMP_IN = {
  '0%': { opacity: 0, transform: [{ scale: 2.4 }, { rotate: '-22deg' }] },
  '60%': { opacity: 1, transform: [{ scale: 0.92 }, { rotate: '-9deg' }], animationTimingFunction: CSS_EASE_OUT },
  '100%': { opacity: 1, transform: [{ scale: 1 }, { rotate: '-10deg' }] },
};

/**
 * Turntable for long operations (rendering, saving). While busy the record turns and the tonearm moves from the
 * outer groove toward the label as `progress` (0..1) grows. When the work ends the arm lifts off,
 * the record stops and a stamp lands with the outcome.
 */
export function Stage({
  tone,
  progress = 0,
  seed,
  word,
  size = 200,
}: {
  tone: StageTone;
  progress?: number;
  seed: string;
  /** Stamp text for a confirmed success ("Saved", "Shared"). Warnings and failures keep their own words. */
  word?: string;
  size?: number;
}) {
  const busy = tone === 'busy';
  const reduced = useReducedMotion();
  // Ink flecks thrown out from the stamp when it hits, one keyframe set per fleck.
  const shards = useMemo(
    () =>
      SHARDS.map((f) => ({
        long: f.long,
        keys: {
          from: { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: '0deg' }, { scale: 1 }] },
          to: { opacity: 0, transform: [{ translateX: Math.cos(f.angle) * size * f.reach }, { translateY: Math.sin(f.angle) * size * f.reach }, { rotate: `${f.spin}deg` }, { scale: 0.4 }] },
        },
      })),
    [size],
  );
  // Pivot sits top-right of the record. 0deg parks the arm beside it; 20deg..37deg runs outer groove to label.
  const angle = busy ? 20 + 17 * Math.max(0, Math.min(1, progress)) : 0;
  const pivot = { x: size * 1.08, y: size * 0.03 };
  const stamp = busy ? null : STAMP[tone];
  return (
    <View style={{ width: size * 1.15, height: size, alignSelf: 'center' }} {...hidden}>
      {/* The deck takes the hit: a short downward jolt when the stamp lands. */}
      <Animated.View style={[StyleSheet.absoluteFill, stamp && !reduced ? { animationName: JOLT, animationDuration: '340ms', animationDelay: `${IMPACT_AT}ms` } : null]}>
        <Record size={size} seed={seed} spinning={busy} />
        <Animated.View
          style={{
            position: 'absolute',
            left: pivot.x - 6,
            top: pivot.y,
            width: 12,
            height: size * 0.9,
            alignItems: 'center',
            transformOrigin: '50% 0%',
            transform: [{ rotate: `${angle}deg` }],
            transitionProperty: 'transform',
            transitionDuration: '700ms',
            transitionTimingFunction: CSS_EASE_IN_OUT,
          }}
        >
          <View style={{ flex: 1, width: 3, borderRadius: 2, backgroundColor: colors.textDim }} />
          <View style={{ width: 12, height: 20, borderRadius: 2, backgroundColor: colors.text }} />
        </Animated.View>
        <View style={[s.pivot, { left: pivot.x - 10, top: pivot.y - 10 }]} />
      </Animated.View>
      {stamp ? (
        <View key={tone} style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
          {/* Shockwave and flying ink at the moment of impact. Hidden until then (opacity 0 outside the animation). */}
          {reduced ? null : (
            <>
              <Animated.View
                style={{
                  position: 'absolute',
                  width: size,
                  height: size,
                  borderRadius: size / 2,
                  borderWidth: 3,
                  borderColor: stamp.color,
                  opacity: 0,
                  animationName: RING,
                  animationDuration: '700ms',
                  animationDelay: `${IMPACT_AT}ms`,
                  animationTimingFunction: CSS_EASE_OUT,
                }}
              />
              {shards.map((f, i) => (
                <Animated.View
                  key={i}
                  style={{
                    position: 'absolute',
                    width: f.long ? 20 : 10,
                    height: f.long ? 5 : 10,
                    backgroundColor: stamp.color,
                    opacity: 0,
                    animationName: f.keys,
                    animationDuration: `${560 + (i % 4) * 70}ms`,
                    animationDelay: `${IMPACT_AT}ms`,
                    animationTimingFunction: CSS_EASE_OUT,
                  }}
                />
              ))}
            </>
          )}
          <Animated.View
            style={[
              s.stamp,
              { borderColor: stamp.color },
              { animationName: STAMP_IN, animationDuration: '460ms', animationDelay: '450ms', animationFillMode: 'backwards' },
            ]}
          >
            <Text style={[s.stampText, { color: stamp.color }]} allowFontScaling={false}>
              {tone === 'success' && word ? word : stamp.word}
            </Text>
          </Animated.View>
        </View>
      ) : null}
    </View>
  );
}

export const GROW = { from: { transform: [{ scaleY: 0 }] }, to: { transform: [{ scaleY: 1 }] } };

const RISE = {
  from: { transform: [{ translateY: '115%' }, { rotate: '7deg' }] },
  to: { transform: [{ translateY: '0%' }, { rotate: '0deg' }] },
};

/** Heading whose words rise one after another out of their own masks, like type sliding up from under a rule. */
export function Reveal({ children, style, delay = 0 }: { children: string; style?: StyleProp<TextStyle>; delay?: number }) {
  const reduced = useReducedMotion();
  const words = children.split(/\s+/).filter(Boolean);
  const size = StyleSheet.flatten(style)?.fontSize ?? 16;
  return (
    <View accessible accessibilityRole="header" accessibilityLabel={children} style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: size * 0.22 }}>
      {words.map((w, i) => (
        <View key={i} style={{ overflow: 'hidden' }} {...hidden}>
          <Animated.Text
            style={[
              style,
              reduced ? null : { animationName: RISE, animationDuration: '850ms', animationDelay: `${delay + i * 75}ms`, animationFillMode: 'backwards', animationTimingFunction: CSS_EASE_OUT },
            ]}
          >
            {w}
          </Animated.Text>
        </View>
      ))}
    </View>
  );
}

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

/**
 * Number on mechanical wheels. Each digit rolls up from 0 on mount and to its new value on change,
 * the left wheels taking longest, like a tape counter. Non-digits (separators) stay still.
 */
export function Odometer({ value, style }: { value: string; style?: StyleProp<TextStyle> }) {
  const reduced = useReducedMotion();
  const [on, setOn] = useState(reduced);
  useEffect(() => {
    if (on) return;
    const id = setTimeout(() => setOn(true), 120);
    return () => clearTimeout(id);
  }, [on]);
  const chars = Array.from(value);
  return (
    <View style={{ flexDirection: 'row' }} accessible accessibilityLabel={value}>
      {chars.map((ch, i) => {
        // Keyed from the right, so the ones wheel stays the ones wheel when the number grows a digit.
        const place = chars.length - i;
        if (!/[0-9]/.test(ch))
          return (
            <Text key={place} style={style} {...hidden}>
              {ch}
            </Text>
          );
        return (
          <View key={place} style={{ overflow: 'hidden' }} {...hidden}>
            {/* Sized by the real digit, so a narrow 1 leaves no gap once the wheel stops. */}
            <Text style={[style, { opacity: 0 }]}>{ch}</Text>
            <Animated.View
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                transform: [{ translateY: `${-(on ? Number(ch) : 0) * 10}%` }],
                transitionProperty: 'transform',
                transitionDuration: reduced ? '0ms' : `${650 + place * 160}ms`,
                transitionTimingFunction: CSS_EASE_OUT,
              }}
            >
              {DIGITS.map((d) => (
                <Text key={d} style={[style, { textAlign: 'center' }]}>
                  {d}
                </Text>
              ))}
            </Animated.View>
          </View>
        );
      })}
    </View>
  );
}

/** Loading indicator: a small record turning. `hole` matches whatever it sits on. */
export function Spinner({ size = 28, color = colors.text, hole = colors.bg }: { size?: number; color?: string; hole?: string }) {
  const focused = useIsFocused();
  return (
    <Animated.View
      accessibilityRole="progressbar"
      accessibilityLabel="Loading"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        alignItems: 'center',
        justifyContent: 'center',
        animationName: SPIN,
        animationDuration: '1.1s',
        animationIterationCount: 'infinite',
        animationTimingFunction: 'linear',
        animationPlayState: focused ? 'running' : 'paused',
      }}
    >
      <View style={{ width: size * 0.42, height: size * 0.42, borderRadius: size, backgroundColor: hole }} />
      <View style={{ position: 'absolute', top: size * 0.12, width: size * 0.12, height: size * 0.12, borderRadius: size, backgroundColor: hole }} />
    </Animated.View>
  );
}

/** Error entrance: a short, decaying head-shake. Web keeps no entrance (custom Keyframes break web layout). */
export const shake = WEB
  ? undefined
  : new Keyframe({
      0: { transform: [{ translateX: 0 }] },
      15: { transform: [{ translateX: -10 }] },
      30: { transform: [{ translateX: 8 }] },
      45: { transform: [{ translateX: -6 }] },
      60: { transform: [{ translateX: 4 }] },
      80: { transform: [{ translateX: -2 }] },
      100: { transform: [{ translateX: 0 }] },
    }).duration(520);

const s = StyleSheet.create({
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, height: 560, overflow: 'hidden' },
  record: { backgroundColor: '#121211', borderWidth: 1, borderColor: colors.border, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  groove: { position: 'absolute', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(242,239,232,0.07)' },
  pivot: { position: 'absolute', width: 20, height: 20, borderRadius: 10, backgroundColor: colors.bgRaised, borderWidth: 2, borderColor: colors.textDim },
  stamp: { borderWidth: 3, borderRadius: radius.sm, paddingHorizontal: 14, backgroundColor: bgAlpha(0.85), transform: [{ rotate: '-10deg' }] },
  stampText: { fontFamily: fonts.display, fontSize: 48, lineHeight: 56, letterSpacing: 2, textTransform: 'uppercase' },
});
