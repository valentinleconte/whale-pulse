import type { Whale } from '../types';

// 32 × 32 = 1 024 combinations: stable, readable names for whales the leaderboard leaves anonymous.
const ADJ = ['Silent', 'Iron', 'Amber', 'Hollow', 'Swift', 'Pale', 'Crimson', 'Velvet', 'Frost', 'Ember', 'Quiet', 'Golden', 'Shadow', 'Salt', 'Storm', 'Ivory', 'Cobalt', 'Lunar', 'Rust', 'Ashen', 'Wild', 'Deep', 'Bright', 'Grey', 'Copper', 'Jade', 'Onyx', 'Coral', 'Misty', 'Solar', 'Tidal', 'Obsidian'];
const CREATURE = ['Orca', 'Narwhal', 'Kraken', 'Marlin', 'Beluga', 'Manta', 'Sperm', 'Humpback', 'Dolphin', 'Leviathan', 'Shark', 'Squid', 'Walrus', 'Seal', 'Barracuda', 'Grouper', 'Sunfish', 'Nautilus', 'Octopus', 'Eel', 'Tuna', 'Swordfish', 'Remora', 'Moray', 'Sturgeon', 'Pike', 'Halibut', 'Stingray', 'Albatross', 'Pelican', 'Cachalot', 'Bluefin'];

function hash(s: string, seed: number): number {
  let h = seed >>> 0;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

export function nicknameFor(address: string): string {
  const a = address.toLowerCase();
  return `${ADJ[hash(a, 0x811c9dc5) % ADJ.length]} ${CREATURE[hash(a, 0x9e3779b9) % CREATURE.length]}`;
}

/** The leaderboard's own name when it has one, otherwise a stable nickname. */
export function displayName(w: Whale): string {
  return w.label.includes('…') ? nicknameFor(w.address) : w.label;
}

/** Short dollars. Under $1k the exact amount: "$0k" reads like a bug. */
export function usd(n: number): string {
  if (n >= 999_500) return `$${(n / 1e6).toFixed(1)}M`;
  return n >= 999.5 ? `$${Math.round(n / 1e3)}k` : `$${Math.round(n)}`;
}

export function formatPosition(szi: number | undefined): string {
  if (szi === undefined) return 'BTC position unknown';
  if (szi === 0) return 'flat on BTC';
  return `${szi > 0 ? 'long' : 'short'} ${Math.abs(szi).toFixed(1)} BTC`;
}
