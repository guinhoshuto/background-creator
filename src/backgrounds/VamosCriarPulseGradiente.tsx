import React from 'react';
import {AbsoluteFill, Easing, interpolate, random, useCurrentFrame, useVideoConfig} from 'remotion';

const params = {
  backgroundColor: '#05060f', // base color at the edges of the frame
  centerColor: '#0e1328', // base gradient color at the center
  pulseColorA: '#4295f6', // 1st pulse color (blue)
  pulseColorB: '#4691f5', // 2nd pulse color (nearly identical blue)
  coreColor: '#4e9af6', // color of the glow at the center (very close to the pulse blues)
  intensity: 1, // overall brightness of the pulses (0 to 2)
  speed: 1, // pulse cycles per loop per wave (whole number for a seamless loop)
  waveCount: 4, // number of waves travelling at the same time (even = clean A/B alternation)
  pulseSize: 320, // thickness of each pulse band in px
  pulseGrowth: 1.6, // how much the band widens as it reaches the edges
  reach: 1.08, // how far the pulse travels, relative to the frame corner
  easeOut: true, // waves start fast at the center and slow down at the edges
  coreSize: 340, // radius of the central glow in px
  coreIntensity: 0.25, // brightness of the central glow
  coreBreath: 0.12, // how much the central glow breathes with each pulse
  vignette: 0.6, // darkening of the corners (0 to 1)
  ellipseStretch: 1.25, // horizontal stretch of the pulse (1 = circle)
  softness: 60, // base blur of the pulse bands in px (higher = smoother)
  ringSmoothSteps: 10, // gradient stops per side of each band (higher = smoother falloff)
  blobMode: false, // true = irregular blob-shaped rings that wobble as they grow
  blobWobble: 0.16, // how irregular the blob rings are (0 = perfect ellipse)
  blobLobes: 4, // number of overlapping wave layers shaping each blob
  blobMorphSpeed: 2, // wobble cycles per loop (whole number for a seamless loop)
  blobGrowthWobble: 1.5, // how much the shape keeps changing while each ring grows
  blobStrokeScale: 0.9, // ring thickness relative to pulseSize
};

const hexToRgb = (hex: string): [number, number, number] => {
  const clean = hex.replace('#', '');
  const value = parseInt(clean, 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
};

const rgba = (hex: string, alpha: number) => {
  const [r, g, b] = hexToRgb(hex);
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(4)})`;
};

const smooth = (t: number) => {
  const s = t * t * (3 - 2 * t);
  return s * s * (3 - 2 * s);
};

export const VamosCriarPulseGradiente: React.FC = () => {
  const frame = useCurrentFrame();
  const {durationInFrames, width, height} = useVideoConfig();

  const cycles = Math.max(1, Math.round(params.speed));
  const waves = Math.max(1, Math.round(params.waveCount));
  const loopT = (frame % durationInFrames) / durationInFrames;
  const stretch = Math.max(0.2, params.ellipseStretch);
  const steps = Math.max(2, Math.round(params.ringSmoothSteps));

  const maxRadius = Math.hypot(width / 2 / stretch, height / 2) * params.reach;
  const colors = [params.pulseColorA, params.pulseColorB];

  const lobes = Math.max(1, Math.round(params.blobLobes));
  const morphCycles = Math.round(params.blobMorphSpeed);
  const cx = width / 2;
  const cy = height / 2;
  const pointCount = 160;

  const pulseLayers = Array.from({length: waves}, (_, i) => {
    const phase = (((loopT * cycles + i / waves) % 1) + 1) % 1;
    const progress = params.easeOut
      ? Easing.out(Easing.sin)(phase)
      : phase;
    const radius = progress * maxRadius;
    const band = params.pulseSize * (1 + (params.pulseGrowth - 1) * phase);
    const alpha =
      interpolate(phase, [0, 0.25, 0.6, 1], [0, 1, 0.7, 0], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
        easing: Easing.inOut(Easing.sin),
      }) * Math.min(1, params.intensity);
    const boost = Math.max(0, params.intensity - 1);
    const color = colors[i % colors.length];
    const peak = alpha * (0.85 + boost * 0.15);
    const inner = Math.max(0, radius - band);
    const outer = radius + band;
    // Stops are measured along the horizontal ray, so scale by stretch
    const stops: string[] = [`${rgba(color, 0)} 0px`];
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const pos = inner + (radius - inner) * t;
      stops.push(`${rgba(color, peak * smooth(t))} ${pos * stretch}px`);
    }
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      const pos = radius + (outer - radius) * t;
      stops.push(`${rgba(color, peak * smooth(1 - t))} ${pos * stretch}px`);
    }
    const gradient = `radial-gradient(ellipse ${maxRadius * stretch}px ${maxRadius}px at 50% 50%, ${stops.join(', ')})`;

    // Blob ring path: radius modulated by seeded harmonics that drift over time and growth
    let path = '';
    if (params.blobMode) {
      const time = loopT * Math.PI * 2 * morphCycles;
      const growth = phase * Math.PI * 2 * params.blobGrowthWobble;
      const amp = params.blobWobble * (0.5 + 0.5 * phase);
      const harmonics = Array.from({length: lobes}, (_, k) => ({
        freq: 2 + k + Math.floor(random(`blob-f-${i}-${k}`) * 2),
        offset: random(`blob-p-${i}-${k}`) * Math.PI * 2,
        weight: (0.5 + random(`blob-w-${i}-${k}`) * 0.5) / (1 + k * 0.5),
        dir: random(`blob-d-${i}-${k}`) > 0.5 ? 1 : -1,
      }));
      const totalWeight = harmonics.reduce((s, h) => s + h.weight, 0) || 1;
      const pts: string[] = [];
      for (let p = 0; p < pointCount; p++) {
        const theta = (p / pointCount) * Math.PI * 2;
        let n = 0;
        for (const h of harmonics) {
          n += h.weight * Math.sin(h.freq * theta + h.offset + h.dir * (time + growth));
        }
        const r = Math.max(0, radius * (1 + (amp * n) / totalWeight));
        const x = cx + Math.cos(theta) * r * stretch;
        const y = cy + Math.sin(theta) * r;
        pts.push(`${p === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`);
      }
      path = `${pts.join(' ')} Z`;
    }

    return {
      key: i,
      gradient,
      glow: alpha * (0.4 + boost * 0.3),
      path,
      color,
      peak,
      strokeWidth: band * params.blobStrokeScale,
    };
  });

  const breath = Math.sin(loopT * Math.PI * 2 * cycles * waves);
  const coreRadius = params.coreSize * (1 + params.coreBreath * breath);
  const coreAlpha = params.coreIntensity * params.intensity * (0.85 + 0.15 * breath);

  return (
    <AbsoluteFill style={{backgroundColor: params.backgroundColor, overflow: 'hidden'}}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse ${maxRadius * stretch}px ${maxRadius}px at 50% 50%, ${params.centerColor} 0%, ${params.backgroundColor} 100%)`,
        }}
      />
      {params.blobMode
        ? pulseLayers.map((layer) => (
            <AbsoluteFill
              key={layer.key}
              style={{
                mixBlendMode: 'screen',
                filter: `blur(${params.softness + layer.glow * 24}px)`,
              }}
            >
              <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
                <path
                  d={layer.path}
                  fill="none"
                  stroke={layer.color}
                  strokeOpacity={Math.max(0, Math.min(1, layer.peak))}
                  strokeWidth={layer.strokeWidth}
                  strokeLinejoin="round"
                />
              </svg>
            </AbsoluteFill>
          ))
        : pulseLayers.map((layer) => (
            <AbsoluteFill
              key={layer.key}
              style={{
                background: layer.gradient,
                mixBlendMode: 'screen',
                filter: `blur(${params.softness + layer.glow * 24}px)`,
              }}
            />
          ))}
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse ${coreRadius * 2 * stretch}px ${coreRadius * 2}px at 50% 50%, ${rgba(params.coreColor, coreAlpha)} 0%, ${rgba(params.pulseColorA, coreAlpha * 0.5)} 45%, ${rgba(params.pulseColorB, 0)} 100%)`,
          mixBlendMode: 'screen',
          filter: `blur(${params.softness}px)`,
        }}
      />
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse at 50% 50%, rgba(0,0,0,0) 45%, ${rgba(params.backgroundColor, params.vignette)} 100%)`,
        }}
      />
    </AbsoluteFill>
  );
};

VamosCriarPulseGradiente.displayName = 'PulseGradiente';

// New name: Pulse Gradiente (alias keeps the original export working)
export const PulseGradiente = VamosCriarPulseGradiente;
