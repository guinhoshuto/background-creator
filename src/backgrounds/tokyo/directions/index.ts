// Looks of the Tokyo street, picked by the `direction` prop: each one is a file drawn over the finished scene
// (what two looks share lives in `shared.ts`). `none` builds nothing and changes no pixel. A look is created on
// the first frame that asks for it. The values are the ids the buyer's names map to (Neon District, Megacity,
// Hologram); the files keep the study numbers: district is d01.ts, megacity d02.ts and hologram d03.ts.
import type * as THREE from 'three';
import type {TokyoPalette} from '../palette';
import {createTokyoDirectionD01} from './d01';
import {createTokyoDirectionD02} from './d02';
import {createTokyoDirectionD03} from './d03';

export const TOKYO_DIRECTIONS = ['none', 'district', 'megacity', 'hologram'] as const;
export type TokyoDirection = (typeof TOKYO_DIRECTIONS)[number];

export type TokyoDirectionContext = {
  scene: THREE.Scene;
  /** The loaded city model, for studies that read its boxes (the distant towers). */
  city: THREE.Object3D;
  camera: THREE.Camera;
  palette: TokyoPalette;
};
/** What a study gets every frame: the loop phase in radians (whole cycles only) and the sky colour prop. */
export type TokyoDirectionFrame = {phase: number; backgroundColor: string};
export type TokyoDirectionLayer = {draw: (frame: TokyoDirectionFrame) => void; dispose: () => void};

const STUDIES: Record<TokyoDirection, ((context: TokyoDirectionContext) => TokyoDirectionLayer) | null> = {
  none: null,
  district: createTokyoDirectionD01,
  megacity: createTokyoDirectionD02,
  hologram: createTokyoDirectionD03,
};

export const createTokyoDirections = (context: TokyoDirectionContext) => {
  let current: TokyoDirection = 'none';
  let layer: TokyoDirectionLayer | null = null;
  return {
    draw(direction: TokyoDirection, frame: TokyoDirectionFrame) {
      if (direction !== current) {
        layer?.dispose();
        layer = null;
        current = 'none';
        if (direction !== 'none') {
          const study = STUDIES[direction];
          if (!study) throw new Error(`Tokyo direction ${direction} has no study yet; use none or a direction that is built.`);
          layer = study(context);
          current = direction;
        }
      }
      layer?.draw(frame);
    },
    dispose() {
      layer?.dispose();
      layer = null;
      current = 'none';
    },
  };
};
