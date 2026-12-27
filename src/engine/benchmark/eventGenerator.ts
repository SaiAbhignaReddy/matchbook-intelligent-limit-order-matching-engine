import { EngineEvent, EventDistributionSummary, Side } from '../models/types';

/**
 * Mulberry32 deterministic PRNG so both engines always receive
 * identical, reproducible order streams for a given seed.
 */
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface EventGenerationOptions {
  basePrice?: number;
  priceRange?: number;
}

export interface GeneratedEventStream {
  events: EngineEvent[];
  distribution: EventDistributionSummary;
}

/**
 * Generates a reproducible, realistic exchange event stream with exact target mix:
 * - 40% limit orders designed to initially rest (with shared & distinct integer price levels)
 * - 30% marketable orders (mix of small partial-fill orders and large multi-level sweeps)
 * - 15% valid cancellation events referencing previously placed active orders
 * - 15% additional limit orders near mid-price
 */
export function generateEventStreamWithStats(
  count: number,
  seed = 42,
  options?: EventGenerationOptions
): GeneratedEventStream {
  const rng = createRng(seed);
  let midPrice = options?.basePrice ?? 10000;
  const priceRange = Math.max(40, Math.floor(options?.priceRange ?? 160));
  const halfRange = Math.floor(priceRange / 2);

  const events: EngineEvent[] = new Array(count);
  const placedIds: string[] = [];
  let orderCounter = 0;

  let restingLimitCount = 0;
  let marketableCount = 0;
  let cancelCount = 0;
  let additionalLimitCount = 0;

  for (let i = 0; i < count; i++) {
    // Subtle integer-tick drift on mid-price to exercise AVL rotations & new price levels
    if (i > 0 && i % 100 === 0) {
      const drift = Math.floor(rng() * 5) - 2;
      midPrice = Math.max(1000, midPrice + drift);
    }

    const r = rng();

    // 15% cancellations (valid references to previously placed order IDs)
    // Early bootstrap (< 25 placed IDs) emits resting limit orders so cancels always have valid targets
    if (r >= 0.85 && placedIds.length >= 25) {
      const idx = Math.floor(rng() * placedIds.length);
      const id = placedIds[idx];
      // Swap-pop keeps sampling O(1)
      placedIds[idx] = placedIds[placedIds.length - 1];
      placedIds.pop();
      events[i] = { type: 'CANCEL', orderId: id };
      cancelCount += 1;
      continue;
    }

    orderCounter += 1;
    const orderId = `O-${orderCounter}`;
    const side: Side = rng() < 0.5 ? 'BUY' : 'SELL';
    let price: number;
    let quantity: number;

    if (r < 0.40 || (r >= 0.85 && placedIds.length < 25)) {
      // 40% limit orders designed to initially rest behind the mid-price
      // Half cluster on tight integer ticks (multiple orders per price level for FIFO queues),
      // half spread across many distinct integer price levels (balancing AVL depth)
      const isClustered = rng() < 0.5;
      const offset = isClustered
        ? 4 + Math.floor(rng() * 14) // tight ticks: shared price levels
        : 10 + Math.floor(rng() * halfRange); // wide ticks: many distinct levels
      price = side === 'BUY' ? Math.max(1, midPrice - offset) : midPrice + offset;
      // Mix of resting sizes including larger orders that get partially filled
      quantity = rng() < 0.7 ? 20 + Math.floor(rng() * 80) : 100 + Math.floor(rng() * 250);
      restingLimitCount += 1;
    } else if (r < 0.70) {
      // 30% marketable orders designed to cross the opposite book
      const crossOffset = Math.floor(rng() * 28);
      price = side === 'BUY' ? midPrice + crossOffset : Math.max(1, midPrice - crossOffset);
      const sizeRoll = rng();
      if (sizeRoll < 0.40) {
        // Small orders producing partial fills against resting queue heads
        quantity = 1 + Math.floor(rng() * 15);
      } else if (sizeRoll < 0.80) {
        // Medium orders matching one or two resting orders
        quantity = 20 + Math.floor(rng() * 90);
      } else {
        // Large sweep orders consuming multiple resting orders & price levels
        quantity = 180 + Math.floor(rng() * 420);
      }
      marketableCount += 1;
    } else {
      // 15% additional limit orders placed close to mid (mixed resting/crossing)
      const nearOffset = Math.floor((rng() - 0.5) * 16);
      price = Math.max(1, midPrice + nearOffset);
      quantity = 10 + Math.floor(rng() * 120);
      additionalLimitCount += 1;
    }

    placedIds.push(orderId);
    events[i] = { type: 'PLACE', orderId, side, price, quantity };
  }

  return {
    events,
    distribution: {
      totalEvents: count,
      restingLimitCount,
      marketableCount,
      cancelCount,
      additionalLimitCount,
    },
  };
}

/**
 * Backward-compatible helper returning only the deterministic event array.
 */
export function generateEventStream(
  count: number,
  seed = 42,
  options?: EventGenerationOptions
): EngineEvent[] {
  return generateEventStreamWithStats(count, seed, options).events;
}
