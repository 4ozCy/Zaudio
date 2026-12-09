/** Display face (condensed poster grotesque), loaded in the root layout. Never combine with fontWeight. */
export const fonts = { display: 'BigShouldersDisplay-Black', displayBold: 'BigShouldersDisplay-Bold' } as const;

export const colors = {
  bg: '#0B0B0A',
  /** Opaque panel colour for things that must hide what's behind them. */
  bgRaised: '#161614',
  surface: 'rgba(242,239,232,0.05)',
  surfaceStrong: 'rgba(242,239,232,0.10)',
  border: 'rgba(242,239,232,0.12)',
  /** Outlines that must read as controls (secondary buttons, inputs). */
  borderStrong: 'rgba(242,239,232,0.34)',
  text: '#F2EFE8',
  textDim: '#ABA69C',
  textFaint: '#7A756C',
  /** Ink on paper: primary actions and selection are paper white. Colour comes from the music (covers, artist tints). */
  accent: '#F2EFE8',
  accentText: '#0B0B0A',
  accentSoft: 'rgba(242,239,232,0.10)',
  success: '#7BD88F',
  danger: '#FF5A4E',
  dangerText: '#160404',
  dangerSoft: 'rgba(255,90,78,0.12)',
  warn: '#F6C453',
  warnSoft: 'rgba(246,196,83,0.12)',
  /** Sheet/dialog scrim. */
  scrim: 'rgba(0,0,0,0.7)',
};

/** Type roles. Display roles use the poster face in capitals; reading text stays on the system face. */
export const type = {
  display: { color: colors.text, fontFamily: fonts.display, fontSize: 46, lineHeight: 48, textTransform: 'uppercase' },
  title: { color: colors.text, fontFamily: fonts.displayBold, fontSize: 26, lineHeight: 30, textTransform: 'uppercase' },
  number: { color: colors.text, fontFamily: fonts.display, fontSize: 42, lineHeight: 46, fontVariant: ['tabular-nums'] },
  rowTitle: { color: colors.text, fontSize: 15, fontWeight: '600' },
  body: { color: colors.textDim, fontSize: 15, lineHeight: 21 },
  meta: { color: colors.textFaint, fontSize: 13, lineHeight: 18 },
  status: { fontSize: 11, fontWeight: '700', letterSpacing: 1.6 },
} as const;

/** The page colour at an opacity, for fades into the background. */
export const bgAlpha = (a: number) => `rgba(11,11,10,${a})`;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };
export const radius = { sm: 4, md: 6, lg: 10 };

/** Stable colours for a name: the same playlist, album or artist always gets the same hue. */
export function tint(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  const hue = h % 360;
  return {
    /** Sleeve colour. */
    bg: `hsl(${hue}, 42%, 30%)`,
    /** Type on the sleeve. */
    fg: `hsl(${hue}, 70%, 84%)`,
    soft: `hsla(${hue}, 42%, 30%, 0.35)`,
    /** Bright mark on black: artist bars, label dots. */
    ink: `hsl(${hue}, 62%, 60%)`,
  };
}
