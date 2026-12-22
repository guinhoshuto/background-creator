/**
 * The three colour schemes of Sunday Groove, by the names buyers know from the Groove backgrounds: the
 * same colours as presets/groove-flowers-<scheme>.json (tests/sunday-groove-lib.test.ts holds them together).
 * No React, zod or remotion here nor in what this imports: the StreamElements widgets bundle this art.
 */
export const SCHEMES = ['orange-teal', 'green-mustard', 'tomato-pink'] as const;
export type Scheme = (typeof SCHEMES)[number];

/** A colour by its role, the same place in `colors` and in `shades`. */
export type Tint = 0 | 1 | 2 | 3 | 4;
export const MAIN = 0, CREAM = 1, COOL = 2, WARM = 3, DEEP = 4;

type Five = readonly [main: string, cream: string, cool: string, warm: string, deep: string];
/** `ink` draws every contour and every flat shadow; `shades` prints the dots of the colour in the same place. */
export type Palette = {readonly ink: string; readonly colors: Five; readonly shades: Five};

export const PALETTES: Readonly<Record<Scheme, Palette>> = {
  'orange-teal': {
    ink: '#33170C',
    colors: ['#E2611F', '#FBE6BE', '#1E8C86', '#F1AE2B', '#A93A12'],
    shades: ['#B8430F', '#EFC27A', '#13625F', '#D98514', '#7C2509'],
  },
  'green-mustard': {
    ink: '#262310',
    colors: ['#8A9A35', '#F7EBCB', '#4A5A2A', '#E3A92B', '#B4552A'],
    shades: ['#66751F', '#E3CC94', '#35421B', '#BF8213', '#8A3B17'],
  },
  'tomato-pink': {
    ink: '#34102A',
    colors: ['#E8492F', '#FCE4D4', '#7E2B59', '#F6A84E', '#F08BA8'],
    shades: ['#B93020', '#F2BFA8', '#5B1A3F', '#DF8429', '#D7648A'],
  },
};

/** What a box is printed in. Each tone also has its own art (parts.ts, squareSleeve). */
export const TONES = ['main', 'cool', 'warm'] as const;
export type Tone = (typeof TONES)[number];
export const TONE_TINT: Readonly<Record<Tone, Tint>> = {main: MAIN, cool: COOL, warm: WARM};
