import { createHash } from 'node:crypto';
import { NaiveOrderBook } from '../algorithms/naive/NaiveOrderBook';
import { OptimizedOrderBook } from '../algorithms/optimized/OptimizedOrderBook';
import {
  BenchmarkAggregateMetrics,
  BenchmarkJobState,
  BenchmarkRunMetrics,
  BenchmarkSizeResult,
  BenchmarkSuiteResult,
  BenchmarkVerificationResult,
  EngineEvent,
  EventDistributionSummary,
  OrderRequest,
} from '../models/types';
import { generateEventStream, generateEventStreamWithStats } from './eventGenerator';

export const BENCHMARK_EVENT_SIZES = [10_000, 50_000, 100_000, 500_000, 1_000_000] as const;

export interface BenchmarkOptions {
  sizes?: number[];
  runsPerSize?: number;
  seed?: number;
  includeNaive?: boolean;
  maxNaiveEventSize?: number;
  naiveTimeoutMs?: number;
}

export interface BenchmarkProgressUpdate {
  phase: BenchmarkJobState['phase'];
  currentSizeIndex: number;
  totalSizes: number;
  currentSize: number;
  currentRun: number;
  runsPerSize: number;
  processedEvents: number;
  totalEventsInCurrentRun: number;
  completedWorkUnits: number;
  totalWorkUnits: number;
  percentComplete: number;
  elapsedMs: number;
  message: string;
}

export interface BenchmarkAsyncCallbacks {
  onProgress?: (progress: BenchmarkProgressUpdate) => void;
  shouldCancel?: () => boolean;
}

export class BenchmarkCancelledError extends Error {
  constructor() {
    super('Benchmark cancelled by user.');
    this.name = 'BenchmarkCancelledError';
  }
}

interface BenchmarkableBook {
  insertTimeMs: number;
  matchTimeMs: number;
  cancelTimeMs: number;
  insertCount: number;
  matchCount: number;
  cancelAttemptCount: number;
  partialFills: number;
  cancellations: number;
  maxActiveOrders: number;
  operationsPerformed: number;
  ordersScanned: number;
  rotations?: number;
  placeOrder: (req: OrderRequest) => unknown;
  cancelOrder: (orderId: string) => unknown;
  getTradeCount: () => number;
  getCompactBookState: () => CompactBookState;
}

type CompactBookLevel = {
  price: number;
  orders: Array<{ orderId: string; remainingQty: number; sequence: number }>;
};

type CompactBookState = {
  bids: CompactBookLevel[];
  asks: CompactBookLevel[];
};

function getHeapMb(): number {
  return process.memoryUsage().heapUsed / (1024 * 1024);
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

function averageRuns(runs: BenchmarkRunMetrics[]): BenchmarkAggregateMetrics {
  const n = runs.length || 1;
  const sum = (fn: (r: BenchmarkRunMetrics) => number) =>
    runs.reduce((acc, r) => acc + fn(r), 0) / n;

  return {
    totalTimeMs: sum((r) => r.totalTimeMs),
    throughputOpsPerSec: sum((r) => r.throughputOpsPerSec),
    avgLatencyUs: sum((r) => r.avgLatencyUs),
    insertLatencyUs: sum((r) => r.insertLatencyUs),
    matchLatencyUs: sum((r) => r.matchLatencyUs),
    cancelLatencyUs: sum((r) => r.cancelLatencyUs),
    peakMemoryMb: runs.length > 0 ? Math.max(...runs.map((r) => r.peakMemoryMb)) : 0,
    memoryDeltaMb: runs.length > 0 ? Math.max(...runs.map((r) => r.memoryDeltaMb)) : 0,
    executedTrades: Math.round(sum((r) => r.executedTrades)),
    partialFills: Math.round(sum((r) => r.partialFills)),
    cancellations: Math.round(sum((r) => r.cancellations)),
    maxActiveRestingOrders: Math.round(sum((r) => r.maxActiveRestingOrders)),
    operationsPerformed: Math.round(sum((r) => r.operationsPerformed)),
    ordersScanned: Math.round(sum((r) => r.ordersScanned)),
    rotations: Math.round(sum((r) => r.rotations)),
  };
}

function sumDistributions(list: EventDistributionSummary[]): EventDistributionSummary {
  if (list.length === 0) {
    return {
      totalEvents: 0,
      restingLimitCount: 0,
      marketableCount: 0,
      cancelCount: 0,
      additionalLimitCount: 0,
    };
  }
  const n = list.length;
  return {
    totalEvents: Math.round(list.reduce((a, d) => a + d.totalEvents, 0) / n),
    restingLimitCount: Math.round(list.reduce((a, d) => a + d.restingLimitCount, 0) / n),
    marketableCount: Math.round(list.reduce((a, d) => a + d.marketableCount, 0) / n),
    cancelCount: Math.round(list.reduce((a, d) => a + d.cancelCount, 0) / n),
    additionalLimitCount: Math.round(list.reduce((a, d) => a + d.additionalLimitCount, 0) / n),
  };
}

function compareSideLevels(
  label: 'BUY' | 'SELL',
  optLevels: CompactBookLevel[],
  naiveLevels: CompactBookLevel[]
): { identical: boolean; detail: string | null } {
  if (optLevels.length !== naiveLevels.length) {
    return {
      identical: false,
      detail: `${label} price level count mismatch: Opt ${optLevels.length} vs Naive ${naiveLevels.length}`,
    };
  }
  for (let i = 0; i < optLevels.length; i++) {
    const oLvl = optLevels[i];
    const nLvl = naiveLevels[i];
    if (oLvl.price !== nLvl.price) {
      return {
        identical: false,
        detail: `${label} price level #${i} mismatch: Opt ${oLvl.price} vs Naive ${nLvl.price}`,
      };
    }
    if (oLvl.orders.length !== nLvl.orders.length) {
      return {
        identical: false,
        detail: `${label} queue size mismatch at price ${oLvl.price}: Opt ${oLvl.orders.length} vs Naive ${nLvl.orders.length}`,
      };
    }
    for (let j = 0; j < oLvl.orders.length; j++) {
      const oo = oLvl.orders[j];
      const no = nLvl.orders[j];
      if (oo.orderId !== no.orderId || oo.remainingQty !== no.remainingQty) {
        return {
          identical: false,
          detail: `${label} FIFO entry mismatch at price ${oLvl.price}[${j}]: Opt ${oo.orderId}:${oo.remainingQty} vs Naive ${no.orderId}:${no.remainingQty}`,
        };
      }
    }
  }
  return { identical: true, detail: null };
}

function compareActiveIdsAndRemaining(
  optBook: CompactBookState,
  naiveBook: CompactBookState
): {
  activeOrderIdsIdentical: boolean;
  remainingQuantitiesIdentical: boolean;
  activeOrderCountOptimized: number;
  activeOrderCountNaive: number;
  detail: string | null;
} {
  const optMap = new Map<string, number>();
  const naiveMap = new Map<string, number>();

  for (const lvl of optBook.bids) {
    for (const o of lvl.orders) optMap.set(o.orderId, o.remainingQty);
  }
  for (const lvl of optBook.asks) {
    for (const o of lvl.orders) optMap.set(o.orderId, o.remainingQty);
  }
  for (const lvl of naiveBook.bids) {
    for (const o of lvl.orders) naiveMap.set(o.orderId, o.remainingQty);
  }
  for (const lvl of naiveBook.asks) {
    for (const o of lvl.orders) naiveMap.set(o.orderId, o.remainingQty);
  }

  let activeOrderIdsIdentical = optMap.size === naiveMap.size;
  let remainingQuantitiesIdentical = true;
  let detail: string | null = null;

  for (const [id, optQty] of optMap.entries()) {
    if (!naiveMap.has(id)) {
      activeOrderIdsIdentical = false;
      detail = detail ?? `Active order ${id} present in Optimized book but missing in Naive book`;
    } else if (naiveMap.get(id) !== optQty) {
      remainingQuantitiesIdentical = false;
      detail =
        detail ??
        `Remaining quantity mismatch for ${id}: Opt ${optQty} vs Naive ${naiveMap.get(id)}`;
    }
  }
  if (activeOrderIdsIdentical) {
    for (const id of naiveMap.keys()) {
      if (!optMap.has(id)) {
        activeOrderIdsIdentical = false;
        detail = detail ?? `Active order ${id} present in Naive book but missing in Optimized book`;
        break;
      }
    }
  }

  return {
    activeOrderIdsIdentical,
    remainingQuantitiesIdentical,
    activeOrderCountOptimized: optMap.size,
    activeOrderCountNaive: naiveMap.size,
    detail,
  };
}

/**
 * Computes exact SHA-256 digests of the full trade stream for both engines in O(1) memory,
 * and compares complete trade logs, final BUY book, final SELL book, remaining quantities,
 * and active order IDs.
 */
export function verifyEngineParity(
  events: EngineEvent[],
  precomputedBooks?: { optBook: CompactBookState; naiveBook: CompactBookState }
): BenchmarkVerificationResult {
  const optHash = createHash('sha256');
  const naiveHash = createHash('sha256');

  const optBook = new OptimizedOrderBook({
    enableTrace: false,
    trackHistory: false,
    onTrade: (buyId, sellId, price, qty, aggSide, restId, seq) => {
      optHash.update(`${seq}|${buyId}|${sellId}|${price}|${qty}|${aggSide}|${restId}\n`);
    },
  });

  const naiveBook = new NaiveOrderBook({
    trackHistory: false,
    onTrade: (buyId, sellId, price, qty, aggSide, restId, seq) => {
      naiveHash.update(`${seq}|${buyId}|${sellId}|${price}|${qty}|${aggSide}|${restId}\n`);
    },
  });

  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (ev.type === 'PLACE') {
      optBook.placeOrder(ev);
      naiveBook.placeOrder(ev);
    } else {
      optBook.cancelOrder(ev.orderId);
      naiveBook.cancelOrder(ev.orderId);
    }
  }

  const tradeCountOptimized = optBook.getTradeCount();
  const tradeCountNaive = naiveBook.getTradeCount();
  const tradeHashOptimized = optHash.digest('hex').slice(0, 16);
  const tradeHashNaive = naiveHash.digest('hex').slice(0, 16);
  const tradeLogsIdentical =
    tradeCountOptimized === tradeCountNaive && tradeHashOptimized === tradeHashNaive;

  const optState = precomputedBooks?.optBook ?? optBook.getCompactBookState();
  const naiveState = precomputedBooks?.naiveBook ?? naiveBook.getCompactBookState();

  const buyCheck = compareSideLevels('BUY', optState.bids, naiveState.bids);
  const sellCheck = compareSideLevels('SELL', optState.asks, naiveState.asks);
  const idQtyCheck = compareActiveIdsAndRemaining(optState, naiveState);

  const allPassed =
    tradeLogsIdentical &&
    buyCheck.identical &&
    sellCheck.identical &&
    idQtyCheck.remainingQuantitiesIdentical &&
    idQtyCheck.activeOrderIdsIdentical;

  let mismatchDetail: string | null = null;
  if (!tradeLogsIdentical) {
    mismatchDetail = `Trade log digest mismatch: Opt (${tradeCountOptimized}, ${tradeHashOptimized}) vs Naive (${tradeCountNaive}, ${tradeHashNaive})`;
  } else if (buyCheck.detail) {
    mismatchDetail = buyCheck.detail;
  } else if (sellCheck.detail) {
    mismatchDetail = sellCheck.detail;
  } else if (idQtyCheck.detail) {
    mismatchDetail = idQtyCheck.detail;
  }

  return {
    status: allPassed ? 'PASS' : 'FAIL',
    reason: allPassed ? 'All trade logs, order books, quantities, and active IDs match identically.' : mismatchDetail,
    tradeLogsIdentical,
    buyBookIdentical: buyCheck.identical,
    sellBookIdentical: sellCheck.identical,
    remainingQuantitiesIdentical: idQtyCheck.remainingQuantitiesIdentical,
    activeOrderIdsIdentical: idQtyCheck.activeOrderIdsIdentical,
    tradeCountOptimized,
    tradeCountNaive,
    tradeHashOptimized,
    tradeHashNaive,
    activeOrderCountOptimized: idQtyCheck.activeOrderCountOptimized,
    activeOrderCountNaive: idQtyCheck.activeOrderCountNaive,
    mismatchDetail,
  };
}

/**
 * Cooperative async version of verifyEngineParity so large verification passes
 * never block the Express HTTP or WebSocket event loop.
 */
async function verifyEngineParityAsync(
  events: EngineEvent[],
  precomputedBooks: { optBook: CompactBookState; naiveBook: CompactBookState },
  shouldCancel?: () => boolean,
  onSlice?: (processed: number) => void
): Promise<BenchmarkVerificationResult> {
  const optHash = createHash('sha256');
  const naiveHash = createHash('sha256');

  const optBook = new OptimizedOrderBook({
    enableTrace: false,
    trackHistory: false,
    onTrade: (buyId, sellId, price, qty, aggSide, restId, seq) => {
      optHash.update(`${seq}|${buyId}|${sellId}|${price}|${qty}|${aggSide}|${restId}\n`);
    },
  });

  const naiveBook = new NaiveOrderBook({
    trackHistory: false,
    onTrade: (buyId, sellId, price, qty, aggSide, restId, seq) => {
      naiveHash.update(`${seq}|${buyId}|${sellId}|${price}|${qty}|${aggSide}|${restId}\n`);
    },
  });

  const sliceSize = 1000;
  for (let i = 0; i < events.length; i += sliceSize) {
    if (shouldCancel?.()) throw new BenchmarkCancelledError();
    const end = Math.min(events.length, i + sliceSize);
    for (let j = i; j < end; j++) {
      const ev = events[j];
      if (ev.type === 'PLACE') {
        optBook.placeOrder(ev);
        naiveBook.placeOrder(ev);
      } else {
        optBook.cancelOrder(ev.orderId);
        naiveBook.cancelOrder(ev.orderId);
      }
    }
    onSlice?.(end);
    if (end < events.length) {
      await yieldToEventLoop();
    }
  }

  const tradeCountOptimized = optBook.getTradeCount();
  const tradeCountNaive = naiveBook.getTradeCount();
  const tradeHashOptimized = optHash.digest('hex').slice(0, 16);
  const tradeHashNaive = naiveHash.digest('hex').slice(0, 16);
  const tradeLogsIdentical =
    tradeCountOptimized === tradeCountNaive && tradeHashOptimized === tradeHashNaive;

  const buyCheck = compareSideLevels('BUY', precomputedBooks.optBook.bids, precomputedBooks.naiveBook.bids);
  const sellCheck = compareSideLevels('SELL', precomputedBooks.optBook.asks, precomputedBooks.naiveBook.asks);
  const idQtyCheck = compareActiveIdsAndRemaining(precomputedBooks.optBook, precomputedBooks.naiveBook);

  const allPassed =
    tradeLogsIdentical &&
    buyCheck.identical &&
    sellCheck.identical &&
    idQtyCheck.remainingQuantitiesIdentical &&
    idQtyCheck.activeOrderIdsIdentical;

  let mismatchDetail: string | null = null;
  if (!tradeLogsIdentical) {
    mismatchDetail = `Trade log digest mismatch: Opt (${tradeCountOptimized}, ${tradeHashOptimized}) vs Naive (${tradeCountNaive}, ${tradeHashNaive})`;
  } else if (buyCheck.detail) {
    mismatchDetail = buyCheck.detail;
  } else if (sellCheck.detail) {
    mismatchDetail = sellCheck.detail;
  } else if (idQtyCheck.detail) {
    mismatchDetail = idQtyCheck.detail;
  }

  return {
    status: allPassed ? 'PASS' : 'FAIL',
    reason: allPassed
      ? 'All trade logs, order books, quantities, and active IDs match identically.'
      : mismatchDetail,
    tradeLogsIdentical,
    buyBookIdentical: buyCheck.identical,
    sellBookIdentical: sellCheck.identical,
    remainingQuantitiesIdentical: idQtyCheck.remainingQuantitiesIdentical,
    activeOrderIdsIdentical: idQtyCheck.activeOrderIdsIdentical,
    tradeCountOptimized,
    tradeCountNaive,
    tradeHashOptimized,
    tradeHashNaive,
    activeOrderCountOptimized: idQtyCheck.activeOrderCountOptimized,
    activeOrderCountNaive: idQtyCheck.activeOrderCountNaive,
    mismatchDetail,
  };
}

function unverifiedResult(reason: string): BenchmarkVerificationResult {
  return {
    status: 'UNVERIFIED',
    reason,
    tradeLogsIdentical: false,
    buyBookIdentical: false,
    sellBookIdentical: false,
    remainingQuantitiesIdentical: false,
    activeOrderIdsIdentical: false,
    tradeCountOptimized: 0,
    tradeCountNaive: 0,
    tradeHashOptimized: null,
    tradeHashNaive: null,
    activeOrderCountOptimized: 0,
    activeOrderCountNaive: 0,
    mismatchDetail: null,
  };
}

function aggregateVerification(
  runs: BenchmarkRunMetrics[],
  naiveSkipped: boolean,
  naiveTimedOut: boolean,
  skipReason: string | null
): BenchmarkVerificationResult {
  if (naiveTimedOut || naiveSkipped) {
    return unverifiedResult(skipReason ?? 'Naive engine did not complete for this configuration.');
  }
  const verifiedRuns = runs
    .map((r) => r.verification)
    .filter((v): v is BenchmarkVerificationResult => Boolean(v));

  if (verifiedRuns.length === 0) {
    return unverifiedResult('No parity verification records produced.');
  }

  const firstFail = verifiedRuns.find((v) => v.status === 'FAIL');
  if (firstFail) return firstFail;

  const anyUnverified = verifiedRuns.find((v) => v.status === 'UNVERIFIED');
  if (anyUnverified) return anyUnverified;

  const last = verifiedRuns[verifiedRuns.length - 1];
  return {
    ...last,
    status: 'PASS',
    reason: `All ${verifiedRuns.length} completed trial(s) matched identically across trade logs, BUY/SELL books, remaining quantities, and active order IDs.`,
  };
}

function buildMetrics(
  book: BenchmarkableBook,
  totalEvents: number,
  runIndex: number,
  totalTimeMs: number,
  baseMem: number,
  peakMem: number
): BenchmarkRunMetrics {
  return {
    runIndex,
    totalTimeMs,
    throughputOpsPerSec: totalTimeMs > 0 ? (totalEvents / totalTimeMs) * 1000 : 0,
    avgLatencyUs: totalEvents > 0 ? (totalTimeMs * 1000) / totalEvents : 0,
    insertLatencyUs: book.insertCount > 0 ? (book.insertTimeMs * 1000) / book.insertCount : 0,
    matchLatencyUs: book.matchCount > 0 ? (book.matchTimeMs * 1000) / book.matchCount : 0,
    cancelLatencyUs:
      book.cancelAttemptCount > 0 ? (book.cancelTimeMs * 1000) / book.cancelAttemptCount : 0,
    insertCount: book.insertCount,
    matchCount: book.matchCount,
    cancelAttemptCount: book.cancelAttemptCount,
    peakMemoryMb: Math.max(0.01, peakMem),
    memoryDeltaMb: Math.max(0, peakMem - baseMem),
    executedTrades: book.getTradeCount(),
    partialFills: book.partialFills,
    cancellations: book.cancellations,
    maxActiveRestingOrders: book.maxActiveOrders,
    operationsPerformed: book.operationsPerformed,
    ordersScanned: book.ordersScanned,
    rotations: book.rotations ?? 0,
  };
}

/**
 * Synchronous single-run measurement helper used by unit tests and CLI checks.
 */
function measureEngineRun(
  book: BenchmarkableBook,
  events: EngineEvent[],
  runIndex: number,
  timeoutMs?: number
): { metrics: BenchmarkRunMetrics | null; timedOut: boolean; elapsedMs: number } {
  const baseMem = getHeapMb();
  let peakMem = baseMem;

  const t0 = performance.now();
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (ev.type === 'PLACE') {
      book.placeOrder(ev);
    } else {
      book.cancelOrder(ev.orderId);
    }

    if (i > 0 && i % 2500 === 0) {
      const m = getHeapMb();
      if (m > peakMem) peakMem = m;

      if (timeoutMs !== undefined && performance.now() - t0 > timeoutMs) {
        return {
          metrics: null,
          timedOut: true,
          elapsedMs: performance.now() - t0,
        };
      }
    }
  }

  const totalTimeMs = performance.now() - t0;
  const endMem = getHeapMb();
  if (endMem > peakMem) peakMem = endMem;

  return {
    timedOut: false,
    elapsedMs: totalTimeMs,
    metrics: buildMetrics(book, events.length, runIndex, totalTimeMs, baseMem, peakMem),
  };
}

/**
 * Cooperative async measurement helper that yields via setImmediate between slices.
 * Excludes event-loop yield pauses from totalTimeMs so measured latencies strictly reflect engine CPU work.
 */
async function measureEngineRunAsync(
  book: BenchmarkableBook,
  events: EngineEvent[],
  runIndex: number,
  sliceSize: number,
  timeoutMs: number | undefined,
  shouldCancel?: () => boolean,
  onSlice?: (processed: number) => void
): Promise<{ metrics: BenchmarkRunMetrics | null; timedOut: boolean; elapsedMs: number }> {
  const baseMem = getHeapMb();
  let peakMem = baseMem;
  let totalEngineMs = 0;

  for (let i = 0; i < events.length; i += sliceSize) {
    if (shouldCancel?.()) {
      throw new BenchmarkCancelledError();
    }

    const end = Math.min(events.length, i + sliceSize);
    const sliceStart = performance.now();
    for (let j = i; j < end; j++) {
      const ev = events[j];
      if (ev.type === 'PLACE') {
        book.placeOrder(ev);
      } else {
        book.cancelOrder(ev.orderId);
      }
    }
    totalEngineMs += performance.now() - sliceStart;

    const m = getHeapMb();
    if (m > peakMem) peakMem = m;

    onSlice?.(end);

    if (timeoutMs !== undefined && totalEngineMs > timeoutMs) {
      return {
        metrics: null,
        timedOut: true,
        elapsedMs: totalEngineMs,
      };
    }

    if (end < events.length) {
      await yieldToEventLoop();
    }
  }

  return {
    timedOut: false,
    elapsedMs: totalEngineMs,
    metrics: buildMetrics(book, events.length, runIndex, totalEngineMs, baseMem, peakMem),
  };
}

function warmupEngines(): void {
  const warmEvents = generateEventStream(1500, 999);
  measureEngineRun(new OptimizedOrderBook({ enableTrace: false, trackHistory: false }), warmEvents, 0);
  measureEngineRun(new NaiveOrderBook({ trackHistory: false }), warmEvents, 0);
}

/**
 * Synchronous suite runner retained for CLI checks and automated unit tests.
 */
export function runBenchmarkSuite(options?: BenchmarkOptions): BenchmarkSuiteResult {
  const suiteStart = performance.now();
  const sizes = options?.sizes?.length
    ? options.sizes.filter((s) => Number.isInteger(s) && s >= 1000 && s <= 1_000_000)
    : [10_000];
  const runsPerSize = Math.max(1, Math.min(5, Math.floor(options?.runsPerSize ?? 5)));
  const seed = Number.isFinite(options?.seed) ? Math.floor(options!.seed!) : 1337;
  const includeNaive = options?.includeNaive ?? true;
  const maxNaiveEventSize = Math.min(
    1_000_000,
    Math.max(10_000, options?.maxNaiveEventSize ?? 10_000)
  );
  const naiveTimeoutMs = Math.max(500, Math.min(60_000, options?.naiveTimeoutMs ?? 5_000));

  warmupEngines();

  const results: BenchmarkSizeResult[] = [];

  for (const eventSize of sizes) {
    const optimizedRuns: BenchmarkRunMetrics[] = [];
    const naiveRuns: BenchmarkRunMetrics[] = [];
    const distributions: EventDistributionSummary[] = [];
    let naiveTimedOut = false;
    let naiveTimeoutReason: string | null = null;
    const canAttemptNaive = includeNaive && eventSize <= maxNaiveEventSize;

    for (let r = 0; r < runsPerSize; r++) {
      const { events, distribution } = generateEventStreamWithStats(eventSize, seed + r * 101);
      distributions.push(distribution);

      const optBook = new OptimizedOrderBook({ enableTrace: false, trackHistory: false });
      const optResult = measureEngineRun(optBook, events, r + 1);
      if (optResult.metrics) {
        optimizedRuns.push(optResult.metrics);
      }

      if (canAttemptNaive && !naiveTimedOut) {
        const naiveBook = new NaiveOrderBook({ trackHistory: false });
        const naiveResult = measureEngineRun(naiveBook, events, r + 1, naiveTimeoutMs);
        if (naiveResult.timedOut) {
          naiveTimedOut = true;
          naiveTimeoutReason = `Timed out on run ${r + 1} after ${Math.round(naiveResult.elapsedMs).toLocaleString()} ms (limit ${naiveTimeoutMs.toLocaleString()} ms)`;
          naiveRuns.length = 0;
        } else if (naiveResult.metrics) {
          const verification = verifyEngineParity(events, {
            optBook: optBook.getCompactBookState(),
            naiveBook: naiveBook.getCompactBookState(),
          });
          if (optResult.metrics) optResult.metrics.verification = verification;
          naiveResult.metrics.verification = verification;
          naiveRuns.push(naiveResult.metrics);
        }
      }
    }

    const naiveSkipped = !canAttemptNaive && !naiveTimedOut;
    const skipReason = naiveTimedOut
      ? naiveTimeoutReason
      : naiveSkipped
        ? !includeNaive
          ? 'Disabled by user configuration'
          : `Skipped above configured Naive limit (${maxNaiveEventSize.toLocaleString()} events) due to O(N²) runtime`
        : null;

    results.push({
      eventSize,
      runsRequested: runsPerSize,
      distribution: sumDistributions(distributions),
      optimizedRuns,
      naiveRuns,
      naiveSkipped,
      naiveTimedOut,
      naiveSkipReason: skipReason,
      optimizedAvg: averageRuns(optimizedRuns),
      naiveAvg: naiveRuns.length > 0 ? averageRuns(naiveRuns) : null,
      verification: aggregateVerification(optimizedRuns, naiveSkipped, naiveTimedOut, skipReason),
    });
  }

  return {
    seed,
    runsPerSize,
    naiveTimeoutMs,
    maxNaiveEventSize,
    completedAt: Date.now(),
    totalWallTimeMs: performance.now() - suiteStart,
    results,
  };
}

/**
 * Non-blocking asynchronous suite runner with cooperative slicing, live progress reporting,
 * immediate cancellation support, exact parity verification, and honest timeout reporting.
 */
export async function runBenchmarkSuiteAsync(
  options?: BenchmarkOptions,
  callbacks?: BenchmarkAsyncCallbacks
): Promise<BenchmarkSuiteResult> {
  const suiteStart = performance.now();
  const sizes = options?.sizes?.length
    ? options.sizes.filter((s) => Number.isInteger(s) && s >= 1000 && s <= 1_000_000)
    : [10_000];
  const runsPerSize = Math.max(1, Math.min(5, Math.floor(options?.runsPerSize ?? 5)));
  const seed = Number.isFinite(options?.seed) ? Math.floor(options!.seed!) : 1337;
  const includeNaive = options?.includeNaive ?? true;
  const maxNaiveEventSize = Math.min(
    1_000_000,
    Math.max(10_000, options?.maxNaiveEventSize ?? 50_000)
  );
  const naiveTimeoutMs = Math.max(500, Math.min(60_000, options?.naiveTimeoutMs ?? 8_000));

  warmupEngines();
  if (callbacks?.shouldCancel?.()) throw new BenchmarkCancelledError();

  const totalWorkUnits = sizes.reduce((acc, s) => {
    const canNaive = includeNaive && s <= maxNaiveEventSize;
    return acc + runsPerSize * (canNaive ? 3 : 1); // opt + naive + parity verify
  }, 0);
  let completedWorkUnits = 0;

  const emitProgress = (
    phase: BenchmarkJobState['phase'],
    sizeIdx: number,
    eventSize: number,
    run: number,
    processedEvents: number,
    message: string
  ) => {
    const runFrac = eventSize > 0 ? Math.min(1, processedEvents / eventSize) : 0;
    const pct =
      totalWorkUnits > 0
        ? Math.min(99, Math.round(((completedWorkUnits + runFrac) / totalWorkUnits) * 100))
        : 0;
    callbacks?.onProgress?.({
      phase,
      currentSizeIndex: sizeIdx,
      totalSizes: sizes.length,
      currentSize: eventSize,
      currentRun: run,
      runsPerSize,
      processedEvents,
      totalEventsInCurrentRun: eventSize,
      completedWorkUnits,
      totalWorkUnits,
      percentComplete: pct,
      elapsedMs: performance.now() - suiteStart,
      message,
    });
  };

  const results: BenchmarkSizeResult[] = [];

  for (let sIdx = 0; sIdx < sizes.length; sIdx++) {
    const eventSize = sizes[sIdx];
    const optimizedRuns: BenchmarkRunMetrics[] = [];
    const naiveRuns: BenchmarkRunMetrics[] = [];
    const distributions: EventDistributionSummary[] = [];
    let naiveTimedOut = false;
    let naiveTimeoutReason: string | null = null;
    const canAttemptNaive = includeNaive && eventSize <= maxNaiveEventSize;

    const optSliceSize = eventSize >= 500_000 ? 10_000 : eventSize >= 100_000 ? 5_000 : 2_500;
    const naiveSliceSize = 500;

    for (let r = 0; r < runsPerSize; r++) {
      if (callbacks?.shouldCancel?.()) throw new BenchmarkCancelledError();

      emitProgress(
        'generating',
        sIdx,
        eventSize,
        r + 1,
        0,
        `Generating deterministic stream for ${eventSize.toLocaleString()} events (Trial ${r + 1}/${runsPerSize})`
      );
      await yieldToEventLoop();

      const { events, distribution } = generateEventStreamWithStats(eventSize, seed + r * 101);
      distributions.push(distribution);

      // --- 1. Optimized Engine ---
      const optBook = new OptimizedOrderBook({ enableTrace: false, trackHistory: false });
      const optResult = await measureEngineRunAsync(
        optBook,
        events,
        r + 1,
        optSliceSize,
        undefined,
        callbacks?.shouldCancel,
        (processed) => {
          emitProgress(
            'optimized',
            sIdx,
            eventSize,
            r + 1,
            processed,
            `Running Optimized engine · ${eventSize.toLocaleString()} events · Trial ${r + 1}/${runsPerSize}`
          );
        }
      );
      completedWorkUnits += 1;

      if (optResult.metrics) {
        optimizedRuns.push(optResult.metrics);
      }

      // --- 2. Naive Engine (if enabled & within configured cap) ---
      if (canAttemptNaive) {
        if (!naiveTimedOut) {
          const naiveBook = new NaiveOrderBook({ trackHistory: false });
          const naiveResult = await measureEngineRunAsync(
            naiveBook,
            events,
            r + 1,
            naiveSliceSize,
            naiveTimeoutMs,
            callbacks?.shouldCancel,
            (processed) => {
              emitProgress(
                'naive',
                sIdx,
                eventSize,
                r + 1,
                processed,
                `Running Naive engine · ${eventSize.toLocaleString()} events · Trial ${r + 1}/${runsPerSize}`
              );
            }
          );
          completedWorkUnits += 1;

          if (naiveResult.timedOut) {
            naiveTimedOut = true;
            naiveTimeoutReason = `Timed out on Trial ${r + 1} after ${Math.round(naiveResult.elapsedMs).toLocaleString()} ms (limit ${naiveTimeoutMs.toLocaleString()} ms)`;
            naiveRuns.length = 0;
            // Account for remaining skipped naive/verify units for accurate progress bar
            completedWorkUnits += 1 + (runsPerSize - r - 1) * 2;
          } else if (naiveResult.metrics) {
            // --- 3. Parity Verification ---
            const verification = await verifyEngineParityAsync(
              events,
              {
                optBook: optBook.getCompactBookState(),
                naiveBook: naiveBook.getCompactBookState(),
              },
              callbacks?.shouldCancel,
              (processed) => {
                emitProgress(
                  'verifying',
                  sIdx,
                  eventSize,
                  r + 1,
                  processed,
                  `Verifying trade & order-book parity · ${eventSize.toLocaleString()} events · Trial ${r + 1}/${runsPerSize}`
                );
              }
            );
            completedWorkUnits += 1;

            if (optResult.metrics) optResult.metrics.verification = verification;
            naiveResult.metrics.verification = verification;
            naiveRuns.push(naiveResult.metrics);
          }
        }
      }
    }

    const naiveSkipped = !canAttemptNaive && !naiveTimedOut;
    const skipReason = naiveTimedOut
      ? naiveTimeoutReason
      : naiveSkipped
        ? !includeNaive
          ? 'Disabled by user configuration'
          : `Skipped above configured Naive cap (${maxNaiveEventSize.toLocaleString()} events) due to O(N²) runtime`
        : null;

    results.push({
      eventSize,
      runsRequested: runsPerSize,
      distribution: sumDistributions(distributions),
      optimizedRuns,
      naiveRuns,
      naiveSkipped,
      naiveTimedOut,
      naiveSkipReason: skipReason,
      optimizedAvg: averageRuns(optimizedRuns),
      naiveAvg: naiveRuns.length > 0 ? averageRuns(naiveRuns) : null,
      verification: aggregateVerification(optimizedRuns, naiveSkipped, naiveTimedOut, skipReason),
    });
  }

  return {
    seed,
    runsPerSize,
    naiveTimeoutMs,
    maxNaiveEventSize,
    completedAt: Date.now(),
    totalWallTimeMs: performance.now() - suiteStart,
    results,
  };
}
