// Shared motion values (from the expo-animation skill tables). Builders live at module scope so they aren't rebuilt per render.
import { cubicBezier, Easing, FadeIn, FadeInDown, FadeOut, Keyframe, LinearTransition, ReduceMotion, ZoomIn } from 'react-native-reanimated';

/** Strong ease-out for CSS transitions. */
export const CSS_EASE_OUT = cubicBezier(0.23, 1, 0.32, 1);
/** On-screen movement (sliding pill). */
export const CSS_EASE_IN_OUT = cubicBezier(0.77, 0, 0.175, 1);
export const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
export const EASE_IN = Easing.bezier(0.55, 0, 1, 0.45);

/** Durations (ms): press acknowledgement, small state change, content swap, sheet/dialog. */
export const DUR = { press: 120, state: 180, content: 240, sheet: 300 } as const;
/** Springs only where a finger was involved (expo-animation skill table). */
export const SPRING = {
  sheet: { duration: DUR.sheet, dampingRatio: 0.9, reduceMotion: ReduceMotion.System },
  snapBack: { duration: 400, dampingRatio: 0.8, reduceMotion: ReduceMotion.System },
} as const;

/** Content the user asked for arriving: short rise + fade. Reduced motion keeps only the fade. */
export const enterUp = (delay = 0) => FadeInDown.duration(250).delay(delay).easing(EASE_OUT).reduceMotion(ReduceMotion.System);
export const enterFade = FadeIn.duration(200).easing(EASE_OUT);
export const exitFade = FadeOut.duration(150);
/** Reflow when rows are added, removed or reordered in a short (non-virtualized) list. */
export const reflow = LinearTransition.duration(200).easing(EASE_OUT).reduceMotion(ReduceMotion.System);

/** Rare confirmed-success moment: settle from 0.9 with a touch of overshoot. */
// Web: Reanimated pins custom Keyframe entrances to `position: absolute` afterwards (layout collapses), so use a built-in.
export const popIn =
  process.env.EXPO_OS === 'web'
    ? ZoomIn.duration(380).reduceMotion(ReduceMotion.System)
    : new Keyframe({
        0: { opacity: 0, transform: [{ scale: 0.9 }] },
        60: { opacity: 1, transform: [{ scale: 1.04 }] },
        100: { opacity: 1, transform: [{ scale: 1 }] },
      })
        .duration(380)
        .reduceMotion(ReduceMotion.System);

/** Counter change: new value rises in, old value rises out. Fast enough for rapid toggling. */
export const rollIn = new Keyframe({
  0: { opacity: 0, transform: [{ translateY: 14 }] },
  100: { opacity: 1, transform: [{ translateY: 0 }], easing: EASE_OUT },
})
  .duration(DUR.state)
  .reduceMotion(ReduceMotion.System);
export const rollOut = new Keyframe({
  0: { opacity: 1, transform: [{ translateY: 0 }] },
  100: { opacity: 0, transform: [{ translateY: -14 }], easing: EASE_IN },
})
  .duration(DUR.press)
  .reduceMotion(ReduceMotion.System);
