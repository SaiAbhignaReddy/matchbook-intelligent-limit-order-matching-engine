export type Side = 'BUY' | 'SELL';

export type OrderStatus = 'ACTIVE' | 'PARTIAL' | 'FILLED' | 'CANCELLED';

export interface Order {
  orderId: string;
  side: Side;
  price: number; // Integer price ticks only
  quantity: number; // Original integer quantity
  remainingQty: number; // Current unfilled integer quantity
  status: OrderStatus;
  sequence: number; // Strictly monotonic arrival sequence for FIFO priority
  timestamp: number; // Unix ms timestamp
}

export interface OrderRequest {
  orderId: string;
  side: Side;
  price: number;
  quantity: number;
}

export interface Trade {
  tradeId: string;
  buyOrderId: string;
  sellOrderId: string;
  price: number; // Executed strictly at resting order's price (integer ticks)
  quantity: number;
  aggressorSide: Side;
  restingOrderId: string;
  sequence: number;
  timestamp: number;
}

export interface PriceLevelOrder {
  orderId: string;
  side: Side;
  price: number;
  quantity: number;
  remainingQty: number;
  sequence: number;
  status: OrderStatus;
}

export interface PriceLevelSummary {
  price: number;
  totalQty: number;
  orderCount: number;
  orders: PriceLevelOrder[];
}

export interface SerializedAVLNode {
  price: number;
  height: number;
  balanceFactor: number;
  totalQty: number;
  orderCount: number;
  orders: PriceLevelOrder[];
  left: SerializedAVLNode | null;
  right: SerializedAVLNode | null;
}

export interface HashMapEntryView {
  orderId: string;
  side: Side;
  price: number;
  remainingQty: number;
  sequence: number;
  queuePosition: number;
}

export type AlgorithmStepType =
  | 'ORDER_RECEIVED'
  | 'SEARCH_BEST'
  | 'MATCH_PARTIAL'
  | 'MATCH_FILL'
  | 'INSERT_NODE'
  | 'ENQUEUE_ORDER'
  | 'DEQUEUE_ORDER'
  | 'ROTATE_LL'
  | 'ROTATE_RR'
  | 'ROTATE_LR'
  | 'ROTATE_RL'
  | 'DELETE_NODE'
  | 'LEVEL_REMOVED'
  | 'HASH_SET'
  | 'HASH_DELETE'
  | 'ORDER_CANCELLED'
  | 'BEST_UPDATE';

export interface AlgorithmStep {
  id: number;
  type: AlgorithmStepType;
  side: Side | 'BOTH';
  title: string;
  detail: string;
  price?: number;
  orderId?: string;
  qty?: number;
  rotationNodes?: number[];
  snapshotAfter?: {
    bidTree: SerializedAVLNode | null;
    askTree: SerializedAVLNode | null;
    hashMap: HashMapEntryView[];
    bestBid: number | null;
    bestAsk: number | null;
  };
}

export interface ExecutionResult {
  order: Order;
  trades: Trade[];
  filledQty: number;
  remainingQty: number;
  operationsPerformed: number;
  ordersScanned: number;
  rotations: number;
  steps: AlgorithmStep[];
}

export interface CancelResult {
  cancelled: boolean;
  order: Order | null;
  operationsPerformed: number;
  ordersScanned: number;
  rotations: number;
  steps: AlgorithmStep[];
}

export interface BookMetrics {
  operationsPerformed: number;
  ordersScanned: number;
  comparisons: number;
  rotations: number;
  hashLookups: number;
  bestBid: number | null;
  bestAsk: number | null;
  spread: number | null;
  activeOrderCount: number;
  activeBuyCount: number;
  activeSellCount: number;
  bidPriceLevels: number;
  askPriceLevels: number;
  totalExecutedTrades: number;
  totalTradedVolume: number;
  partialFillCount: number;
  cancelledCount: number;
  completedCount: number;
}

export interface OrderBookSnapshot {
  bids: PriceLevelSummary[]; // Highest price first
  asks: PriceLevelSummary[]; // Lowest price first
  bestBid: number | null;
  bestAsk: number | null;
  spread: number | null;
  orders: Order[]; // Most recent first for UI tables
  trades: Trade[]; // Most recent first
  metrics: BookMetrics;
  bidTree: SerializedAVLNode | null;
  askTree: SerializedAVLNode | null;
  hashMap: HashMapEntryView[];
  recentSteps: AlgorithmStep[];
  lastUpdated: number;
}

export type EngineEvent =
  | { type: 'PLACE'; orderId: string; side: Side; price: number; quantity: number }
  | { type: 'CANCEL'; orderId: string };

export interface EngineRunSummary {
  implementation: 'NAIVE' | 'OPTIMIZED';
  totalTimeMs: number;
  avgLatencyUs: number;
  insertTimeMs: number;
  matchTimeMs: number;
  cancelTimeMs: number;
  operationsPerformed: number;
  ordersScanned: number;
  comparisons: number;
  rotations: number;
  hashLookups: number;
  executedTrades: number;
  partialFills: number;
  cancellations: number;
  finalBestBid: number | null;
  finalBestAsk: number | null;
  remainingOrders: number;
  trades: Trade[];
  finalBookState: {
    bids: Array<{ price: number; orders: Array<{ orderId: string; remainingQty: number; sequence: number }> }>;
    asks: Array<{ price: number; orders: Array<{ orderId: string; remainingQty: number; sequence: number }> }>;
  };
}

export interface ComparisonResult {
  eventCount: number;
  seed: number;
  naive: EngineRunSummary;
  optimized: EngineRunSummary;
  speedupFactor: number;
  operationsReductionPct: number;
  tradesIdentical: boolean;
  bookStateIdentical: boolean;
  mismatchReason: string | null;
}

export interface EventDistributionSummary {
  totalEvents: number;
  restingLimitCount: number;
  marketableCount: number;
  cancelCount: number;
  additionalLimitCount: number;
}

export interface BenchmarkVerificationResult {
  status: 'PASS' | 'FAIL' | 'UNVERIFIED';
  reason: string | null;
  tradeLogsIdentical: boolean;
  buyBookIdentical: boolean;
  sellBookIdentical: boolean;
  remainingQuantitiesIdentical: boolean;
  activeOrderIdsIdentical: boolean;
  tradeCountOptimized: number;
  tradeCountNaive: number;
  tradeHashOptimized: string | null;
  tradeHashNaive: string | null;
  activeOrderCountOptimized: number;
  activeOrderCountNaive: number;
  mismatchDetail: string | null;
}

export interface BenchmarkRunMetrics {
  runIndex: number;
  totalTimeMs: number;
  throughputOpsPerSec: number;
  avgLatencyUs: number;
  insertLatencyUs: number;
  matchLatencyUs: number;
  cancelLatencyUs: number;
  insertCount: number;
  matchCount: number;
  cancelAttemptCount: number;
  peakMemoryMb: number;
  memoryDeltaMb: number;
  executedTrades: number;
  partialFills: number;
  cancellations: number;
  maxActiveRestingOrders: number;
  operationsPerformed: number;
  ordersScanned: number;
  rotations: number;
  verification?: BenchmarkVerificationResult;
}

export interface BenchmarkAggregateMetrics {
  totalTimeMs: number;
  throughputOpsPerSec: number;
  avgLatencyUs: number;
  insertLatencyUs: number;
  matchLatencyUs: number;
  cancelLatencyUs: number;
  peakMemoryMb: number;
  memoryDeltaMb: number;
  executedTrades: number;
  partialFills: number;
  cancellations: number;
  maxActiveRestingOrders: number;
  operationsPerformed: number;
  ordersScanned: number;
  rotations: number;
}

export interface BenchmarkSizeResult {
  eventSize: number;
  runsRequested: number;
  distribution: EventDistributionSummary;
  optimizedRuns: BenchmarkRunMetrics[];
  naiveRuns: BenchmarkRunMetrics[];
  naiveSkipped: boolean;
  naiveTimedOut: boolean;
  naiveSkipReason: string | null;
  optimizedAvg: BenchmarkAggregateMetrics;
  naiveAvg: BenchmarkAggregateMetrics | null;
  verification: BenchmarkVerificationResult;
}

export interface BenchmarkSuiteResult {
  seed: number;
  runsPerSize: number;
  naiveTimeoutMs: number;
  maxNaiveEventSize: number;
  completedAt: number;
  totalWallTimeMs: number;
  results: BenchmarkSizeResult[];
}

export type BenchmarkJobStatus = 'idle' | 'running' | 'completed' | 'cancelled' | 'failed';

export interface BenchmarkJobState {
  jobId: string;
  status: BenchmarkJobStatus;
  phase: 'generating' | 'optimized' | 'naive' | 'verifying' | 'done';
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
  seed: number;
  includeNaive: boolean;
  maxNaiveEventSize: number;
  naiveTimeoutMs: number;
  message: string;
  error: string | null;
  result: BenchmarkSuiteResult | null;
}

