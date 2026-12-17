import type { Bias } from '../types';

/** Aggregate long/short exposure of the tracked whales, weighted by notional. */
export function computeBias(positions: { szi: number; px: number }[]): Bias {
  let longNtl = 0;
  let shortNtl = 0;
  for (const p of positions) {
    const ntl = Math.abs(p.szi) * p.px;
    if (p.szi > 0) longNtl += ntl;
    else if (p.szi < 0) shortNtl += ntl;
  }
  const total = longNtl + shortNtl;
  return { longNtl, shortNtl, ratio: total ? (longNtl - shortNtl) / total : 0 };
}
