import {at, bone, circle, fill, ink, line, q, rect, rust, sand, times, travel} from './art';

const cross = (x: number, y: number, opacity: number) =>
  at(x, y, line('M-7 0H7M0 -7V7', ink, 2, opacity));

const ruling = (step: number, opacity: number) => line(
  times(Math.ceil(1920 / step), i => `M${i * step} 0v1080`)
  + times(Math.ceil(1080 / step), i => `M0 ${i * step}h1920`), ink, 1, opacity);

export const surveyScene = ({seed}: {seed: number}, frame: number, length: number) => {
  const phase = ((frame % length + length) % length) / length;
  const offset = ((seed % 101) + 101) % 101 / 101;
  return [{id: 'meridian', opacity: 1, cursor: travel(phase + offset + 0.15),
    orbit: travel(phase + offset + 0.32), elevation: travel(phase + offset + 0.08)}];
};
export type Reading = ReturnType<typeof surveyScene>[number];

export const paperBase = () => rect(0, 0, 1920, 1080, sand) + ruling(32, 0.072)
  + times(2, edge => at(45, edge ? 1059 : 18, times(46, i =>
    rect(i * 40, 0, i % 5 ? 4 : 20, 3, ink, i % 5 ? 0.24 : 0.5))))
  + times(2, side => times(11, i => cross(side ? 1900 : 20, 40 + i * 100, 0.26)));
export const paperReading = ({cursor}: Reading) => rect(45 + cursor * 1800, 16, 9, 7, ink, 0.74)
  + rect(1845 - cursor * 1800, 1057, 9, 7, ink, 0.74);

export const sky = () => rect(0, 0, 1920, 1080, bone) + ruling(36, 0.095)
  + rect(69, 57, 1782, 3, ink) + rect(69, 140, 1782, 1, ink)
  + times(3, i => circle(1393, 493, 280 + i * 18, ink, i ? 1.5 : 2, i ? 0.32 : 0.66))
  + times(4, i => cross(1393 + Math.round(316 * Math.sin(i * Math.PI / 2)), 493 + Math.round(316 * Math.cos(i * Math.PI / 2)), 0.92));

// The hatching is fixed to the horizon. Intersect both edges of each stroke with the disc
// so the ends stay inside it, even in the first frame that touches a stroke.
const radius = 252;
const disc = (cy: number) => circle(0, cy, radius, rust) + times(16, i => {
  const y = 457 + i * 10, width = q(2 + i * 0.21);
  const far = Math.abs(y - cy) + width / 2;
  if (far >= radius) return '';
  const dx = q(Math.sqrt(radius ** 2 - far ** 2));
  return line(`M-${dx} ${y}H${dx}`, bone, width, 0.86);
});

// The crest's last point of contact is near x=1341, cy=842.7. Clear its edge by one pixel.
export const solar = ({orbit, elevation}: Reading, descent?: number) => {
  const y = 485 + (descent === undefined ? 16 * elevation : 359 * descent);
  const angle = -2.62 + 2.1 * orbit;
  const x = 1393;
  return (descent === 1 ? '' : at(x, 0, disc(y)))
    + rect(x - 5 + 298 * Math.cos(angle), 488 + 298 * Math.sin(angle), 10, 10, ink);
};

// Every band is an offset of one cubic crest. Minimum separation is 10 vertical px.
// No contour drifts relative to its neighbours. The base is a quiet, solid ink register.
const ridge = (k: number, j: number) => {
  const z = j * 12;
  if (k === 0) return `M0 ${765 + z}C290 ${590 + z} 298 ${851 + z} 614 ${747 + z}S924 ${470 + z} 1166 ${576 + z}S1500 ${426 + z} 1692 ${562 + z}S1856 ${631 + z} 1920 ${596 + z}`;
  if (k === 1) return `M0 ${861 + z}C261 ${806 + z} 325 ${664 + z} 552 ${790 + z}S909 ${919 + z} 1182 ${766 + z}S1377 ${801 + z} 1597 ${622 + z}S1808 ${548 + z} 1920 ${643 + z}`;
  return `M0 ${908 + z}C140 ${834 + z} 261 ${1021 + z} 452 ${933 + z}S685 ${782 + z} 931 ${917 + z}S1153 ${794 + z} 1377 ${869 + z}S1670 ${663 + z} 1920 ${879 + z}`;
};

export const terrain = () => times(3, k =>
  fill(ridge(k, 0) + 'V1080H0Z', [bone, sand, ink][k]!)
  + times(12, j => line(ridge(k, j), k === 2 ? bone : ink, j % 4 ? 1.6 : 2.2, j ? 0.56 : 1)))
  + rect(0, 973, 1920, 107, ink)
  + times(37, i => rect(72 + i * 49, 990, i % 4 ? 1.5 : 3, i % 4 ? 6 : 17, bone));

export const register = ({cursor}: Reading) => rect(72 + cursor * 1756, 986, 10, 10, bone);
const base = paperBase(), skyLayer = sky(), ridges = terrain();
export const background = (scene: 'field' | 'horizon', reading: Reading, descent?: number) =>
  scene === 'field' ? base + paperReading(reading) : skyLayer + solar(reading, descent) + ridges + register(reading);
