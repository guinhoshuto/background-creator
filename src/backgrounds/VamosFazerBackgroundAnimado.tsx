import React, {useEffect, useMemo, useRef} from 'react';
import {AbsoluteFill, Easing, interpolate, random, useCurrentFrame, useVideoConfig} from 'remotion';

const params = {
  seed: 11, // base seed for every random value
  skyTop: '#f4b8cc', // main pastel pink sky
  skyHigh: '#fde3ec', // brightest glow near the top
  skyBottom: '#cf95bc', // lower mauve sky
  skyBlue: '#4f8ccd', // blue corner (top right)
  skyLavender: '#a39bd0', // lavender transition
  shadowTint: '#4b424f', // deepest shadow tint
  duskTint: '#96778a', // muted mauve for cloud shadows
  cloudLight: '#fff2f7', // lit side of far clouds
  cloudMid: '#f1bfd3', // lit side of near clouds
  cloudShade: '#b07f9f', // underside shade of clouds
  cloudLayers: 5, // number of parallax cloud layers
  puffsPerLayer: 34, // cloud puffs per layer
  horizonTop: 0.4, // vertical position of the farthest layer (share of height)
  horizonBottom: 0.95, // vertical position of the nearest layer
  puffMinR: 70, // puff radius on the far layer, in px
  puffMaxR: 260, // puff radius on the near layer, in px
  layerSpread: 0.16, // vertical scatter of puffs within a layer
  driftBase: 1, // horizontal loops per video for far layer (integer)
  bobAmount: 10, // vertical bob of puffs, in px
  layerHaze: 0.14, // atmospheric haze between layers
  iriHue: 290, // base hue of the iridescent sheen (deg)
  iriSpread: 140, // hue spread across the frame (deg)
  iriCycles: 1, // full hue rotations per loop (integer)
  iriRim: 0.42, // opacity of iridescent cloud rims
  iriOverlay: 0.28, // opacity of the global iridescent overlay
  sheenCycles: 2, // sweeping sheen band passes per loop (integer)
  sheenAlpha: 0.22, // sheen band opacity
  starCount: 320, // number of stars
  starMaxSize: 2.6, // largest star core radius, in px
  starTwinkleMax: 4, // max twinkle cycles per loop (integer)
  flareShare: 0.08, // share of stars with cross flares
  flareLength: 18, // flare length multiplier
  glitterCount: 60, // sparkles in front of clouds
  sunX: 0.38, // glow centre x (share of width)
  sunY: -0.05, // glow centre y (share of height)
  sunGlow: 0.75, // strength of the top glow
  rayCount: 7, // number of soft light rays
  rayAlpha: 0.09, // ray opacity
  meteorCount: 2, // shooting stars per loop
  vignette: 0.32, // corner darkening strength
};

const TAU = Math.PI * 2;

const hexToRgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mixRgb = (a: string, b: string, k: number) => {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  return A.map((v, i) => Math.round(v + (B[i] - v) * k));
};
const rgba = (c: number[], a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const hexA = (hex: string, a: number) => rgba(hexToRgb(hex), a);
const hsla = (h: number, s: number, l: number, a: number) =>
  `hsla(${((h % 360) + 360) % 360},${s}%,${l}%,${a})`;

export const VamosFazerBackgroundAnimado: React.FC = () => {
  const frame = useCurrentFrame();
  const {width, height, durationInFrames} = useVideoConfig();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const margin = params.puffMaxR * 1.6;
  const span = width + margin * 2;

  const seeds = useMemo(() => {
    const s = params.seed;
    const L = params.cloudLayers;
    const layers = Array.from({length: L}, (_, l) => {
      const d = L > 1 ? l / (L - 1) : 0;
      const horizon = params.horizonTop + (params.horizonBottom - params.horizonTop) * d;
      const baseR = params.puffMinR + (params.puffMaxR - params.puffMinR) * d;
      const puffs = Array.from({length: params.puffsPerLayer}, (_, i) => {
        const ry = random(`py${s}-${l}-${i}`);
        return {
          x0: random(`px${s}-${l}-${i}`) * span,
          y: height * (horizon + (ry - 0.6) * params.layerSpread * 2),
          r: baseR * (0.55 + 0.9 * random(`pr${s}-${l}-${i}`)),
          ph: random(`pp${s}-${l}-${i}`) * TAU,
          k: 1 + Math.floor(random(`pk${s}-${i}-${l}`) * 2),
          hue: random(`ph${s}-${l}-${i}`) * 70,
        };
      });
      puffs.sort((a, b) => a.y - b.y);
      return {d, horizon, puffs, cycles: params.driftBase * (l + 1)};
    });
    const stars = Array.from({length: params.starCount}, (_, i) => {
      const yy = Math.pow(random(`sy${s}-${i}`), 1.6);
      return {
        x: random(`sx${s}-${i}`) * width,
        y: yy * height * 0.75,
        size: 0.5 + Math.pow(random(`ss${s}-${i}`), 3) * params.starMaxSize,
        k: 1 + Math.floor(random(`sk${s}-${i}`) * params.starTwinkleMax),
        ph: random(`sp${s}-${i}`) * TAU,
        flare: random(`sf${s}-${i}`) < params.flareShare,
        hue: random(`sh${s}-${i}`) * 120,
      };
    });
    const glitter = Array.from({length: params.glitterCount}, (_, i) => ({
      x: random(`gx${s}-${i}`) * width,
      y: height * (0.45 + random(`gy${s}-${i}`) * 0.5),
      k: 1 + Math.floor(random(`gk${s}-${i}`) * 5),
      ph: random(`gp${s}-${i}`) * TAU,
      size: 1 + random(`gs${s}-${i}`) * 2.2,
    }));
    const rays = Array.from({length: params.rayCount}, (_, i) => ({
      angle: Math.PI * 0.18 + (i / Math.max(1, params.rayCount - 1)) * Math.PI * 0.64 + (random(`ra${s}-${i}`) - 0.5) * 0.12,
      w: 0.03 + random(`rw${s}-${i}`) * 0.06,
      ph: random(`rp${s}-${i}`) * TAU,
    }));
    const meteors = Array.from({length: params.meteorCount}, (_, i) => ({
      start: (i + 0.15 + random(`ms${s}-${i}`) * 0.5) / Math.max(1, params.meteorCount),
      x: width * (0.3 + random(`mx${s}-${i}`) * 0.6),
      y: height * (0.03 + random(`my${s}-${i}`) * 0.2),
    }));
    return {layers, stars, glitter, rays, meteors};
  }, [width, height, span]);

  const t = frame / durationInFrames;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const hueT = 360 * params.iriCycles * t;

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;

    // Sky base
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, params.skyHigh);
    sky.addColorStop(0.3, params.skyTop);
    sky.addColorStop(0.62, params.skyTop);
    sky.addColorStop(1, params.skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);

    // Blue / lavender corner (top right), breathing slowly
    const bx = width * (1.02 + 0.02 * Math.sin(TAU * t));
    const by = height * (0.12 + 0.03 * Math.cos(TAU * t));
    const blue = ctx.createRadialGradient(bx, by, 0, bx, by, width * 0.42);
    blue.addColorStop(0, hexA(params.skyBlue, 0.95));
    blue.addColorStop(0.45, hexA(params.skyLavender, 0.75));
    blue.addColorStop(1, hexA(params.skyLavender, 0));
    ctx.fillStyle = blue;
    ctx.fillRect(0, 0, width, height);

    // Top glow
    const sx = width * params.sunX;
    const sy = height * params.sunY;
    const sun = ctx.createRadialGradient(sx, sy, 0, sx, sy, width * 0.6);
    sun.addColorStop(0, `rgba(255,250,252,${params.sunGlow})`);
    sun.addColorStop(0.4, `rgba(255,228,238,${params.sunGlow * 0.35})`);
    sun.addColorStop(1, 'rgba(255,228,238,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, width, height);

    // Light rays
    ctx.globalCompositeOperation = 'screen';
    seeds.rays.forEach((r) => {
      const a = r.angle + 0.03 * Math.sin(TAU * t + r.ph);
      const alpha = params.rayAlpha * (0.6 + 0.4 * Math.sin(TAU * 2 * t + r.ph));
      const len = height * 1.4;
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, len);
      g.addColorStop(0, `rgba(255,255,255,${alpha})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + Math.cos(a - r.w) * len, sy + Math.sin(a - r.w) * len);
      ctx.lineTo(sx + Math.cos(a + r.w) * len, sy + Math.sin(a + r.w) * len);
      ctx.closePath();
      ctx.fill();
    });

    // Stars
    seeds.stars.forEach((s) => {
      const tw = 0.5 + 0.5 * Math.sin(TAU * s.k * t + s.ph);
      const fade = 1 - interpolate(s.y, [height * 0.3, height * 0.75], [0, 0.85], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
      const a = (0.35 + 0.65 * tw) * fade;
      if (a < 0.02) return;
      const hue = params.iriHue + s.hue + hueT;
      const gr = s.size * 5;
      const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, gr);
      g.addColorStop(0, `rgba(255,255,255,${a})`);
      g.addColorStop(0.25, hsla(hue, 90, 85, a * 0.7));
      g.addColorStop(1, hsla(hue, 90, 80, 0));
      ctx.fillStyle = g;
      ctx.fillRect(s.x - gr, s.y - gr, gr * 2, gr * 2);
      if (s.flare) {
        const len = s.size * params.flareLength * (0.4 + 0.6 * tw);
        const th = Math.max(1, s.size * 0.45);
        const h = ctx.createLinearGradient(s.x - len, 0, s.x + len, 0);
        h.addColorStop(0, 'rgba(255,255,255,0)');
        h.addColorStop(0.5, `rgba(255,255,255,${a * 0.9})`);
        h.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = h;
        ctx.fillRect(s.x - len, s.y - th / 2, len * 2, th);
        const v = ctx.createLinearGradient(0, s.y - len, 0, s.y + len);
        v.addColorStop(0, 'rgba(255,255,255,0)');
        v.addColorStop(0.5, `rgba(255,255,255,${a * 0.9})`);
        v.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = v;
        ctx.fillRect(s.x - th / 2, s.y - len, th, len * 2);
      }
    });

    // Shooting stars
    seeds.meteors.forEach((m) => {
      const dur = 0.07;
      const life = (t - m.start + 1) % 1;
      if (life > dur) return;
      const p = life / dur;
      const e = Easing.out(Easing.quad)(p);
      const a = interpolate(p, [0, 0.2, 1], [0, 1, 0]);
      const dx = -width * 0.35 * e;
      const dy = height * 0.22 * e;
      const hx = m.x + dx;
      const hy = m.y + dy;
      const tx = hx + width * 0.12;
      const ty = hy - height * 0.075;
      const g = ctx.createLinearGradient(hx, hy, tx, ty);
      g.addColorStop(0, `rgba(255,255,255,${a})`);
      g.addColorStop(0.3, hsla(params.iriHue + hueT, 90, 85, a * 0.5));
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    });

    // Clouds
    seeds.layers.forEach((layer) => {
      const lightC = mixRgb(params.cloudLight, params.cloudMid, layer.d);
      const shadeC = mixRgb(params.cloudShade, params.duskTint, layer.d * 0.7);
      const shift = t * layer.cycles * span;
      layer.puffs.forEach((p) => {
        const x = ((p.x0 + shift) % span) - margin;
        const y = p.y + params.bobAmount * (0.5 + layer.d) * Math.sin(TAU * p.k * t + p.ph);
        const r = p.r;

        ctx.globalCompositeOperation = 'source-over';
        // Underside shade
        const sh = ctx.createRadialGradient(x, y + r * 0.3, 0, x, y + r * 0.3, r * 1.05);
        sh.addColorStop(0, rgba(shadeC, 0.6));
        sh.addColorStop(0.6, rgba(shadeC, 0.3));
        sh.addColorStop(1, rgba(shadeC, 0));
        ctx.fillStyle = sh;
        ctx.fillRect(x - r * 1.1, y - r * 0.8, r * 2.2, r * 2.2);

        // Lit body
        const lx = x - r * 0.12;
        const ly = y - r * 0.22;
        const body = ctx.createRadialGradient(lx, ly, 0, lx, ly, r);
        body.addColorStop(0, rgba(lightC, 0.95));
        body.addColorStop(0.5, rgba(lightC, 0.65));
        body.addColorStop(1, rgba(lightC, 0));
        ctx.fillStyle = body;
        ctx.fillRect(lx - r, ly - r, r * 2, r * 2);

        // Iridescent rim
        ctx.globalCompositeOperation = 'screen';
        const hue = params.iriHue + p.hue + hueT + (x / width) * params.iriSpread;
        const rim = ctx.createRadialGradient(x, y - r * 0.1, r * 0.35, x, y - r * 0.1, r * 1.05);
        rim.addColorStop(0, hsla(hue, 85, 70, 0));
        rim.addColorStop(0.72, hsla(hue, 90, 72, params.iriRim * (0.5 + 0.5 * (1 - layer.d))));
        rim.addColorStop(0.88, hsla(hue + 60, 90, 70, params.iriRim * 0.5));
        rim.addColorStop(1, hsla(hue + 90, 90, 70, 0));
        ctx.fillStyle = rim;
        ctx.fillRect(x - r * 1.1, y - r * 1.2, r * 2.2, r * 2.2);
      });

      // Atmospheric haze above this layer
      ctx.globalCompositeOperation = 'source-over';
      const hz = ctx.createLinearGradient(0, height * (layer.horizon - 0.25), 0, height);
      hz.addColorStop(0, hexA(params.skyTop, 0));
      hz.addColorStop(0.4, hexA(params.skyTop, params.layerHaze * (1 - layer.d)));
      hz.addColorStop(1, hexA(params.skyBottom, params.layerHaze * 0.5));
      ctx.fillStyle = hz;
      ctx.fillRect(0, 0, width, height);
    });

    // Glitter over the clouds
    ctx.globalCompositeOperation = 'screen';
    seeds.glitter.forEach((g) => {
      const tw = Math.pow(Math.max(0, Math.sin(TAU * g.k * t + g.ph)), 6);
      if (tw < 0.02) return;
      const r = g.size * 6;
      const hue = params.iriHue + hueT + (g.x / width) * params.iriSpread;
      const gr = ctx.createRadialGradient(g.x, g.y, 0, g.x, g.y, r);
      gr.addColorStop(0, `rgba(255,255,255,${tw})`);
      gr.addColorStop(0.3, hsla(hue, 90, 80, tw * 0.5));
      gr.addColorStop(1, hsla(hue, 90, 80, 0));
      ctx.fillStyle = gr;
      ctx.fillRect(g.x - r, g.y - r, r * 2, r * 2);
    });

    // Global iridescent overlay
    ctx.globalCompositeOperation = 'soft-light';
    const ov = ctx.createLinearGradient(0, 0, width, height);
    for (let i = 0; i <= 4; i++) {
      const h = params.iriHue + hueT + (i / 4) * params.iriSpread * 1.5;
      ov.addColorStop(i / 4, hsla(h, 80, 60, params.iriOverlay));
    }
    ctx.fillStyle = ov;
    ctx.fillRect(0, 0, width, height);

    // Sweeping sheen band
    ctx.globalCompositeOperation = 'screen';
    const bandP = (t * params.sheenCycles) % 1;
    const bandX = -width * 0.5 + bandP * width * 2;
    const band = ctx.createLinearGradient(bandX - 350, 0, bandX + 350, height * 0.35);
    band.addColorStop(0, hsla(params.iriHue + hueT, 90, 75, 0));
    band.addColorStop(0.35, hsla(params.iriHue + hueT + 40, 90, 75, params.sheenAlpha * 0.6));
    band.addColorStop(0.5, `rgba(255,255,255,${params.sheenAlpha})`);
    band.addColorStop(0.65, hsla(params.iriHue + hueT + 140, 90, 75, params.sheenAlpha * 0.6));
    band.addColorStop(1, hsla(params.iriHue + hueT + 180, 90, 75, 0));
    ctx.fillStyle = band;
    ctx.fillRect(0, 0, width, height);

    // Vignette, darker bottom-left
    ctx.globalCompositeOperation = 'multiply';
    const vg = ctx.createRadialGradient(width * 0.55, height * 0.35, height * 0.3, width * 0.55, height * 0.35, width * 0.85);
    vg.addColorStop(0, 'rgba(255,255,255,0)');
    vg.addColorStop(1, hexA(params.shadowTint, params.vignette));
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, width, height);

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }, [frame, t, width, height, span, margin, seeds]);

  return (
    <AbsoluteFill style={{backgroundColor: params.skyTop}}>
      <canvas
        ref={canvasRef}
        width={width}
        height={height}
        style={{width: '100%', height: '100%', display: 'block'}}
      />
    </AbsoluteFill>
  );
};
