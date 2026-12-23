import React, {useEffect, useMemo, useRef} from 'react';
import {AbsoluteFill, Easing, interpolate, random, useCurrentFrame, useVideoConfig} from 'remotion';

const params = {
  seed: 7, // base seed for every random value
  cell: 24, // pixel cell size, in px
  gap: 3, // dark gap between pixels, in px
  background: '#140101', // flat background colour
  fire0: '#140101', // flame ramp, coldest
  fire1: '#240202', // flame ramp
  fire2: '#5a0201', // flame ramp
  fire3: '#900600', // flame ramp
  fire4: '#b01a08', // flame ramp
  fire5: '#d0604a', // flame ramp, hottest
  accentPink: '#b58b81', // reference accent pink
  accentTeal: '#7d3830', // reference accent teal
  accentChance: 0.02, // share of hot cells that turn into accents
  baseHeight: 0.88, // average flame tongue height (share of frame height)
  tongueAmp: 0.2, // tongue height oscillation per column
  tongueCycles: 2, // tongue oscillation cycles per loop
  tongueCycles2: 5, // secondary tongue cycles per loop
  noiseCyclesA: 6, // upward noise scroll cycles per loop (layer A)
  noiseCyclesB: 10, // upward noise scroll cycles per loop (layer B)
  noiseAmount: 0.45, // noise contribution to heat
  flickerCycles: 30, // flicker pulses per loop (10 frames at 300)
  flickerAmount: 0.15, // flicker strength (+/-)
  glowThreshold: 0.55, // heat above which a pixel glows
  glowBlur: 12, // glow blur at full heat, in px
  sparkCount: 110, // number of sparks
  sparkRise: 0.9, // share of the frame height a spark travels per life
  sparkWobble: 8, // lateral spark drift, in px
  sparkColor: '#c0300f', // main spark colour
  sparkPinkShare: 0.2, // share of sparks drawn pink
  hueCycles: 3, // accent pink/teal alternation cycles per loop
  pulseCycles: 30, // global brightness pulses per loop
  pulseAmount: 0.08, // global brightness pulse strength
  columnJitter: 0.35, // static random height offset per column (clumpy, uneven skyline)
  tongueAmp3: 0.12, // extra tongue oscillation with random speed per column
  tongueCycles3Max: 4, // max random tongue cycles per loop for that oscillation
  noiseCyclesC: 7, // upward scroll cycles per loop of the chaotic blob layer
  chaosAmount: 0.35, // strength of irregular blob noise (detached licks and holes)
  cellJitter: 0.12, // static random heat offset per cell
  flickerSpread: 3, // per-cell flicker speed multiplier range (integer)
  heatBase: 0.95, // base heat weight of the flame body (higher = fuller, brighter)
};

const TAU = Math.PI * 2;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export const CopieEsseEstiloAnimacao: React.FC = () => {
  const frame = useCurrentFrame();
  const {width, height, durationInFrames} = useVideoConfig();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const cell = params.cell;
  const cols = Math.ceil(width / cell);
  const rows = Math.ceil(height / cell);

  const seeds = useMemo(() => {
    const s = params.seed;
    const colPhase: number[] = [];
    const colPhase2: number[] = [];
    const colCycles: number[] = [];
    const rawJit: number[] = [];
    const flick: number[] = [];
    const flickK: number[] = [];
    const cellJit: number[] = [];
    const accent: number[] = [];
    const accentPick: number[] = [];
    for (let c = 0; c < cols; c++) {
      colPhase.push(random(`h${s}-${c}`) * TAU);
      colPhase2.push(random(`h2${s}-${c}`) * TAU);
      colCycles.push(1 + Math.floor(random(`hc${s}-${c}`) * params.tongueCycles3Max));
      rawJit.push(random(`hj${s}-${c}`) - 0.5);
    }
    // Smooth the column offsets a little so they form irregular clumps
    const colJit = rawJit.map((v, c) => {
      const l = rawJit[Math.max(0, c - 1)];
      const r = rawJit[Math.min(cols - 1, c + 1)];
      return 0.5 * v + 0.25 * (l + r);
    });
    for (let i = 0; i < cols * rows; i++) {
      flick.push(random(`f${s}-${i}`) * TAU);
      flickK.push(1 + Math.floor(random(`fk${s}-${i}`) * params.flickerSpread));
      cellJit.push(random(`cj${s}-${i}`) - 0.5);
      accent.push(random(`a${s}-${i}`));
      accentPick.push(random(`p${s}-${i}`));
    }
    const sparks = Array.from({length: params.sparkCount}, (_, i) => ({
      x0: random(`sx${s}-${i}`) * width,
      offset: random(`so${s}-${i}`),
      k: 2 + Math.floor(random(`sk${s}-${i}`) * 3),
      pink: random(`sp${s}-${i}`) < params.sparkPinkShare,
    }));
    return {colPhase, colPhase2, colCycles, colJit, flick, flickK, cellJit, accent, accentPick, sparks};
  }, [cols, rows, width]);

  const t = frame / durationInFrames;

  const pulse = 1 + params.pulseAmount * Math.sin(TAU * params.pulseCycles * t);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const ramp = [params.fire0, params.fire1, params.fire2, params.fire3, params.fire4, params.fire5];
    const gap = params.gap;
    const size = cell - gap;
    const hueMix = 0.5 + 0.5 * Math.sin(TAU * params.hueCycles * t);

    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    ctx.fillStyle = params.background;
    ctx.fillRect(0, 0, width, height);

    // Soft vignette: brighter centre-bottom
    const vg = ctx.createRadialGradient(width * 0.5, height * 0.8, 0, width * 0.5, height * 0.8, width * 0.7);
    vg.addColorStop(0, 'rgba(90,2,1,0.35)');
    vg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, width, height);

    const noiseAt = (c: number, y: number) =>
      0.5 +
      0.5 *
        Math.sin(TAU * (y * 3 - t * params.noiseCyclesA) + c * 0.7) *
        Math.sin(TAU * (y * 5 - t * params.noiseCyclesB) + c * 1.3);

    // Irregular blobs: non-harmonic spatial frequencies + random column phases
    const blobAt = (c: number, y: number) =>
      Math.sin(TAU * (y * 2.3 - t * params.noiseCyclesC) + c * 0.53 + seeds.colPhase2[c]) *
      Math.sin(TAU * (y * 1.7 - t * (params.noiseCyclesC - 3)) + c * 0.29 + seeds.colPhase[c] * 0.5) *
      Math.sin(c * 0.17 + TAU * t + seeds.colPhase2[c] * 0.3);

    // Flame field
    for (let c = 0; c < cols; c++) {
      const colH = Math.max(
        0.05,
        params.baseHeight +
          params.columnJitter * seeds.colJit[c] +
          params.tongueAmp * Math.sin(TAU * params.tongueCycles * t + c * 0.35 + seeds.colPhase[c]) +
          0.06 * Math.sin(TAU * params.tongueCycles2 * t + c * 0.9) +
          params.tongueAmp3 * Math.sin(TAU * seeds.colCycles[c] * t + seeds.colPhase2[c])
      );
      for (let r = 0; r < rows; r++) {
        const y = 1 - r / (rows - 1);
        const idx = r * cols + c;
        const n = noiseAt(c, y);
        const b = blobAt(c, y);
        const heat =
          clamp01((colH - y) / colH) * params.heatBase +
          n * params.noiseAmount * (1 - y) +
          b * params.chaosAmount * (1 - y * 0.5) +
          seeds.cellJit[idx] * params.cellJitter;
        const flicker =
          1 +
          params.flickerAmount *
            Math.sin(TAU * params.flickerCycles * seeds.flickK[idx] * t + seeds.flick[idx]);
        const v = clamp01(heat * flicker);
        const level = Math.min(5, Math.floor(v * 6));
        if (level === 0) continue;
        let color = ramp[level];
        if (seeds.accent[idx] > 1 - params.accentChance && v > 0.4) {
          color = seeds.accentPick[idx] < hueMix ? params.accentPink : params.accentTeal;
        }
        if (v > params.glowThreshold) {
          ctx.shadowColor = color;
          ctx.shadowBlur = params.glowBlur * v;
        } else {
          ctx.shadowBlur = 0;
        }
        ctx.fillStyle = color;
        ctx.fillRect(c * cell + gap / 2, r * cell + gap / 2, size, size);
      }
    }
    ctx.shadowBlur = 0;

    // Sparks
    seeds.sparks.forEach((s, i) => {
      const life = (frame * s.k / durationInFrames + s.offset) % 1;
      const opacity = interpolate(life, [0, 0.1, 1], [0, 1, 0], {easing: Easing.out(Easing.quad)});
      if (opacity <= 0.01) return;
      const yRaw = height - life * height * params.sparkRise;
      const xRaw = s.x0 + params.sparkWobble * Math.sin(TAU * s.k * t + i);
      const x = Math.floor(xRaw / cell) * cell;
      const y = Math.floor(yRaw / cell) * cell;
      const color = s.pink ? params.accentPink : params.sparkColor;
      ctx.globalAlpha = opacity;
      ctx.shadowColor = color;
      ctx.shadowBlur = params.glowBlur;
      ctx.fillStyle = color;
      ctx.fillRect(x + gap / 2, y + gap / 2, size, size);
    });
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  }, [frame, t, cell, cols, rows, width, height, durationInFrames, seeds]);

  return (
    <AbsoluteFill style={{backgroundColor: params.background}}>
      <canvas
        ref={canvasRef}
        width={width}
        height={height}
        style={{width: '100%', height: '100%', display: 'block', filter: `brightness(${pulse})`}}
      />
    </AbsoluteFill>
  );
};
