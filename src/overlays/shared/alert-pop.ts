import type {z} from 'zod';

/**
 * The alert play (Sticker Pop v2, AL-A, chosen by the owner on 2026-11-28, board item 143): a box
 * that an alerts widget plays once per event, so the newest event is the only magenta on screen. It
 * is hidden on the file's first step, pops in on the kit's stepped motion (eight poses a second, the
 * stickers' rate), holds, pops out and is hidden again on its last step: frame 0 and frame N are
 * both empty, so the file still meets the loop rule and an alert widget can play it from the start.
 * The pose scales the whole box (outline, fill, side and stickers) round its centre, so everything
 * it draws at the largest pose must fit in the bleed.
 */

/** Poses a second, the kit's stepped motion. */
export const ALERT_STEPS_PER_SECOND = 8;
/** The entrance, from the second step: a small pose, an overshoot, a settle, then rest. */
export const ALERT_POP_IN = [0.86, 1.08, 0.98, 1] as const;
/** The exit, on the two steps before the last: a swell, then a shrink; the last step is empty. */
export const ALERT_POP_OUT = [1.06, 0.55] as const;
/** The largest pose, which the bleed must hold. */
export const ALERT_MAX_SCALE = Math.max(...ALERT_POP_IN, ...ALERT_POP_OUT);
/** The shortest alert: the entrance, one held step, the exit and the two empty steps. */
export const ALERT_MIN_SECONDS = (ALERT_POP_IN.length + ALERT_POP_OUT.length + 3) / ALERT_STEPS_PER_SECOND;

/** How many steps the alert lasts. */
export const alertSteps = (durationSeconds: number) => Math.round(durationSeconds * ALERT_STEPS_PER_SECOND);

/** The alert's scale at `frame` of `durationInFrames`, or null while it is hidden (its first and last steps). */
export const alertScaleAt = (frame: number, durationInFrames: number, durationSeconds: number): number | null => {
  const steps = alertSteps(durationSeconds);
  const wrapped = ((frame % durationInFrames) + durationInFrames) % durationInFrames;
  const step = Math.floor((wrapped * steps) / durationInFrames);
  if (step === 0 || step === steps - 1) return null;
  if (step <= ALERT_POP_IN.length) return ALERT_POP_IN[step - 1]!;
  const out = step - (steps - 1 - ALERT_POP_OUT.length);
  return out >= 0 ? ALERT_POP_OUT[out]! : 1;
};

/**
 * Refuses an alert the file cannot hold, with the way out: too short for its entrance and exit, or
 * drawing past the bleed at its largest pose (the box's half plus its outset, scaled, against the
 * half plus the bleed, on each axis).
 */
export const refineAlert = (
  props: {alert: boolean; durationSeconds: number; width: number; height: number; bleed: number},
  outset: number,
  context: z.RefinementCtx,
) => {
  if (!props.alert) return;
  if (props.durationSeconds < ALERT_MIN_SECONDS) {
    context.addIssue({
      code: 'custom',
      path: ['durationSeconds'],
      message: `An alert needs at least ${ALERT_MIN_SECONDS} s for its entrance and exit: use durationSeconds ${ALERT_MIN_SECONDS} or more.`,
    });
  }
  const need = Math.max(
    (props.width / 2 + outset) * ALERT_MAX_SCALE - props.width / 2,
    (props.height / 2 + outset) * ALERT_MAX_SCALE - props.height / 2,
  );
  if (need > props.bleed) {
    context.addIssue({
      code: 'custom',
      path: ['alert'],
      message: `At its ${ALERT_MAX_SCALE}× pop the alert reaches ${Math.ceil(need)} px past the box and the bleed is ${props.bleed} px: raise bleed to ${Math.ceil(need)}, lower ornamentReach, or turn alert off.`,
    });
  }
};
