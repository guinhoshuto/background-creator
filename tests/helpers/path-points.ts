/** The points of a path made of `M x y` and `L x y` (the trembling line's, tremble.ts). */
export const pathPoints = (d: string) => [...d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => ({x: Number(x), y: Number(y)}));
