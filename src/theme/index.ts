/**
 * Attenzex design tokens. Spec: UI-MASTER-PROMPT.md, sections 4–6.
 *
 * Brand palette: ink #21222D, iris #958CE8, sky #ACD1FD, mist #DBDBE5.
 * The extra shades exist only because the brand colours alone can't pass WCAG contrast:
 *   inkSoft    5.9:1 on paper  - secondary text
 *   lineStrong 3.7:1 on paper  - borders of anything tappable
 *   irisDeep   3.6:1 on paper  - meter fill, focus ring (never text)
 *   danger     5.3:1 on paper  - Absent, below target, destructive
 * iris and sky are fills only: never text on light surfaces, never white text on them.
 */
export const colors = {
  ink: '#21222D',
  inkSoft: '#64646C',
  lineStrong: '#85858C',
  iris: '#958CE8',
  irisDeep: '#857AE0',
  sky: '#ACD1FD',
  mist: '#DBDBE5',
  paper: '#FFFFFF',
  canvas: '#F3F3F7',
  danger: '#C8323F',
  scrim: 'rgba(33, 34, 45, 0.4)',
};

export const fonts = {
  regular: 'AnekLatin_400Regular',
  medium: 'AnekLatin_500Medium',
  semibold: 'AnekLatin_600SemiBold',
  bold: 'AnekLatin_700Bold',
};

export const type = {
  /** The answer sentence on the dark panel. One per screen at most. */
  answer: { fontFamily: fonts.semibold, fontSize: 28, lineHeight: 34, letterSpacing: -0.3 },
  /** The % on a course's detail sheet */
  figure: { fontFamily: fonts.bold, fontSize: 36, lineHeight: 40, letterSpacing: -0.5 },
  heading: { fontFamily: fonts.semibold, fontSize: 24, lineHeight: 30, letterSpacing: -0.2 },
  title: { fontFamily: fonts.semibold, fontSize: 18, lineHeight: 24 },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 24 },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 24 },
  small: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20 },
  smallStrong: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20 },
  mark: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 20 },
};

/** 4-point scale */
export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40 } as const;

/** Radius follows hierarchy: the bigger the surface, the rounder. */
export const radius = { sheet: 24, panel: 20, surface: 16, control: 12, mark: 10, pill: 999 } as const;

export const motion = { press: 100, mark: 150, sheet: 220 } as const;

/** Horizontal page gutter */
export const GUTTER = 20;
/** Minimum touch target */
export const HIT = 48;

/** The only shadow in the app: bottom sheets and the tab bar. */
export const liftShadow = '0px -4px 16px rgba(33, 34, 45, 0.08)';
