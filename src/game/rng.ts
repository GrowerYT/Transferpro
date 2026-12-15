/**
 * Deterministic PRNG (Mulberry32) and integer-cent currency utilities.
 * Zero DOM/React/Three dependencies so simulation runs headlessly in node:test.
 */

export function nextRandom(state: number): { value: number; nextState: number } {
  let t = (state + 0x6d2b79f5) >>> 0;
  const nextState = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextState };
}

export class SeededRng {
  public state: number;

  constructor(seed: number) {
    this.state = (seed >>> 0) || 0x12345678;
  }

  public next(): number {
    const res = nextRandom(this.state);
    this.state = res.nextState;
    return res.value;
  }

  public range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  public int(minInclusive: number, maxInclusive: number): number {
    if (maxInclusive <= minInclusive) return minInclusive;
    return minInclusive + Math.floor(this.next() * (maxInclusive - minInclusive + 1));
  }

  public pickWeighted<T>(items: Array<{ item: T; weight: number }>): T | null {
    let total = 0;
    for (const entry of items) {
      if (entry.weight > 0) total += entry.weight;
    }
    if (total <= 0) return null;
    let roll = this.next() * total;
    for (const entry of items) {
      if (entry.weight <= 0) continue;
      roll -= entry.weight;
      if (roll <= 0) return entry.item;
    }
    return items[items.length - 1]?.item ?? null;
  }
}

export function toCents(dollars: number): number {
  return Math.round(dollars * 100);
}

export function fromCents(cents: number): number {
  return Math.round(cents) / 100;
}

export function roundCents(dollars: number): number {
  return Math.round(dollars * 100) / 100;
}

export function formatMoney(cents: number, signed = false): string {
  const rounded = Math.round(cents);
  const abs = Math.abs(rounded);
  const dollars = Math.floor(abs / 100);
  const rem = abs % 100;
  const formatted = `$${dollars.toLocaleString()}.${String(rem).padStart(2, '0')}`;
  if (rounded < 0) return `-${formatted}`;
  if (signed && rounded > 0) return `+${formatted}`;
  return formatted;
}

export function formatMoneyCompact(cents: number): string {
  const rounded = Math.round(cents);
  const abs = Math.abs(rounded);
  const dollars = Math.floor(abs / 100);
  const rem = abs % 100;
  const sign = rounded < 0 ? '-' : '';
  if (rem === 0 && abs >= 100000) {
    return `${sign}$${dollars.toLocaleString()}`;
  }
  return `${sign}$${dollars.toLocaleString()}.${String(rem).padStart(2, '0')}`;
}

export function nextNickelUp(cents: number): number {
  return (Math.floor(cents / 5) + 1) * 5;
}

export function prevNickelDown(cents: number): number {
  return (Math.ceil(cents / 5) - 1) * 5;
}

export function clampPriceCents(cents: number, minCents: number, maxCents: number): number {
  return Math.max(minCents, Math.min(maxCents, Math.round(cents)));
}
