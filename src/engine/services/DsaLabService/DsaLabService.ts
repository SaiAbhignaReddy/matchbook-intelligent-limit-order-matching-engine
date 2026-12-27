import { NaiveOrderBook } from '../../algorithms/naive/NaiveOrderBook';
import { OptimizedOrderBook } from '../../algorithms/optimized/OptimizedOrderBook';
import { EngineValidationError } from '../MatchingEngine/MatchingEngine';
import {
  EngineEvent,
  HashMapEntryView,
  OrderRequest,
  PriceLevelSummary,
  SerializedAVLNode,
  Side,
  Trade,
} from '../../models/types';

export interface LabEventLogEntry {
  stepNumber: number;
  event: EngineEvent;
  priceComparisons: string[];
  trades: Trade[];
  incomingRemainingQty: number;
  incomingStatus: string;
  naiveTimeUs: number;
  optimizedTimeUs: number;
  naiveOrdersScanned: number;
  optimizedOrdersScanned: number;
  naiveOps: number;
  optimizedOps: number;
  optimizedRotations: number;
  identicalTrades: boolean;
  identicalBook: boolean;
}

export interface LabSnapshot {
  bestBid: number | null;
  bestAsk: number | null;
  bidTree: SerializedAVLNode | null;
  askTree: SerializedAVLNode | null;
  bids: PriceLevelSummary[];
  asks: PriceLevelSummary[];
  hashMap: HashMapEntryView[];
  naiveMetrics: {
    operationsPerformed: number;
    ordersScanned: number;
    comparisons: number;
    totalTimeMs: number;
    executedTrades: number;
    partialFills: number;
    cancellations: number;
    remainingOrders: number;
  };
  optimizedMetrics: {
    operationsPerformed: number;
    ordersScanned: number;
    comparisons: number;
    rotations: number;
    hashLookups: number;
    totalTimeMs: number;
    executedTrades: number;
    partialFills: number;
    cancellations: number;
    remainingOrders: number;
  };
  booksIdentical: boolean;
  tradesIdentical: boolean;
  eventLog: LabEventLogEntry[];
}

/**
 * Isolated dual-engine service powering the DSA Concepts Lab.
 * Runs the real OptimizedOrderBook and NaiveOrderBook side-by-side on identical events.
 */
export class DsaLabService {
  private readonly optimized = new OptimizedOrderBook({
    enableTrace: true,
    trackHistory: true,
    maxHashMapSnapshot: 100,
  });
  private readonly naive = new NaiveOrderBook({ trackHistory: true });
  private readonly seenIds = new Set<string>();
  private eventLog: LabEventLogEntry[] = [];
  private naiveTotalMs = 0;
  private optTotalMs = 0;
  private seq = 0;

  constructor() {
    this.seedSample();
  }

  public reset(): LabSnapshot {
    this.optimized.reset();
    this.naive.reset();
    this.seenIds.clear();
    this.eventLog = [];
    this.naiveTotalMs = 0;
    this.optTotalMs = 0;
    this.seq = 0;
    return this.getSnapshot();
  }

  public seedSample(): LabSnapshot {
    this.reset();
    const initial: OrderRequest[] = [
      { orderId: 'L-B1', side: 'BUY', price: 1000, quantity: 30 },
      { orderId: 'L-B2', side: 'BUY', price: 1000, quantity: 25 },
      { orderId: 'L-B3', side: 'BUY', price: 1000, quantity: 40 },
      { orderId: 'L-B4', side: 'BUY', price: 995, quantity: 50 },
      { orderId: 'L-B5', side: 'BUY', price: 990, quantity: 35 },
      { orderId: 'L-S1', side: 'SELL', price: 1005, quantity: 20 },
      { orderId: 'L-S2', side: 'SELL', price: 1005, quantity: 30 },
      { orderId: 'L-S3', side: 'SELL', price: 1008, quantity: 45 },
      { orderId: 'L-S4', side: 'SELL', price: 1012, quantity: 60 },
    ];
    for (const req of initial) {
      this.placeOrder(req);
    }
    return this.getSnapshot();
  }

  private validate(req: OrderRequest): OrderRequest {
    const orderId = String(req.orderId ?? '').trim();
    if (!orderId || orderId.length > 48 || !/^[A-Za-z0-9._-]+$/.test(orderId)) {
      throw new EngineValidationError('Order ID must be 1–48 alphanumeric characters (dots, hyphens, underscores allowed).');
    }
    if (this.seenIds.has(orderId)) {
      throw new EngineValidationError(`Lab Order ID "${orderId}" already exists.`);
    }
    if (req.side !== 'BUY' && req.side !== 'SELL') {
      throw new EngineValidationError('Side must be BUY or SELL.');
    }
    const price = Number(req.price);
    const quantity = Number(req.quantity);
    if (!Number.isInteger(price) || price <= 0 || price > 1_000_000_000) {
      throw new EngineValidationError('Price must be a positive integer tick.');
    }
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 1_000_000_000) {
      throw new EngineValidationError('Quantity must be a positive integer.');
    }
    return { orderId, side: req.side as Side, price, quantity };
  }

  public placeOrder(rawReq: OrderRequest): LabSnapshot {
    const req = this.validate(rawReq);
    this.seenIds.add(req.orderId);
    this.seq += 1;

    const prevBestBid = this.optimized.getBestBid();
    const prevBestAsk = this.optimized.getBestAsk();
    const priceComparisons: string[] = [];

    if (req.side === 'BUY') {
      if (prevBestAsk === null) {
        priceComparisons.push('No resting SELL orders to compare.');
      } else {
        const crosses = req.price >= prevBestAsk;
        priceComparisons.push(
          `BUY ${req.price} ${crosses ? '>=' : '<'} Best Ask ${prevBestAsk} -> ${crosses ? 'MATCH ELIGIBLE' : 'REST IN BID AVL'}`
        );
      }
    } else {
      if (prevBestBid === null) {
        priceComparisons.push('No resting BUY orders to compare.');
      } else {
        const crosses = req.price <= prevBestBid;
        priceComparisons.push(
          `SELL ${req.price} ${crosses ? '<=' : '>'} Best Bid ${prevBestBid} -> ${crosses ? 'MATCH ELIGIBLE' : 'REST IN ASK AVL'}`
        );
      }
    }

    const nOpsBefore = this.naive.operationsPerformed;
    const nScanBefore = this.naive.ordersScanned;
    const nT0 = performance.now();
    const nRes = this.naive.placeOrder(req);
    const nDtMs = performance.now() - nT0;
    this.naiveTotalMs += nDtMs;

    const oOpsBefore = this.optimized.operationsPerformed;
    const oScanBefore = this.optimized.ordersScanned;
    const oRotBefore = this.optimized.rotations;
    const oT0 = performance.now();
    const oRes = this.optimized.placeOrder(req);
    const oDtMs = performance.now() - oT0;
    this.optTotalMs += oDtMs;

    for (const tr of oRes.trades) {
      priceComparisons.push(
        `Trade ${tr.tradeId}: ${tr.quantity} filled at resting price ${tr.price} (resting ${tr.restingOrderId} had FIFO priority)`
      );
    }

    const identicalTrades =
      nRes.trades.length === oRes.trades.length &&
      nRes.trades.every(
        (t, idx) =>
          t.price === oRes.trades[idx].price &&
          t.quantity === oRes.trades[idx].quantity &&
          t.restingOrderId === oRes.trades[idx].restingOrderId
      );
    const identicalBook =
      JSON.stringify(this.naive.getCompactBookState()) ===
      JSON.stringify(this.optimized.getCompactBookState());

    this.eventLog.unshift({
      stepNumber: this.seq,
      event: { type: 'PLACE', ...req },
      priceComparisons,
      trades: oRes.trades,
      incomingRemainingQty: oRes.remainingQty,
      incomingStatus: oRes.order.status,
      naiveTimeUs: nDtMs * 1000,
      optimizedTimeUs: oDtMs * 1000,
      naiveOrdersScanned: this.naive.ordersScanned - nScanBefore,
      optimizedOrdersScanned: this.optimized.ordersScanned - oScanBefore,
      naiveOps: this.naive.operationsPerformed - nOpsBefore,
      optimizedOps: this.optimized.operationsPerformed - oOpsBefore,
      optimizedRotations: this.optimized.rotations - oRotBefore,
      identicalTrades,
      identicalBook,
    });
    if (this.eventLog.length > 40) {
      this.eventLog.length = 40;
    }

    return this.getSnapshot();
  }

  public cancelOrder(orderId: string): LabSnapshot {
    const cleanId = String(orderId ?? '').trim();
    if (!cleanId) {
      throw new EngineValidationError('Order ID is required.');
    }
    this.seq += 1;

    const nOpsBefore = this.naive.operationsPerformed;
    const nScanBefore = this.naive.ordersScanned;
    const nT0 = performance.now();
    const nOk = this.naive.cancelOrder(cleanId);
    const nDtMs = performance.now() - nT0;
    this.naiveTotalMs += nDtMs;

    const oOpsBefore = this.optimized.operationsPerformed;
    const oScanBefore = this.optimized.ordersScanned;
    const oRotBefore = this.optimized.rotations;
    const oT0 = performance.now();
    const oRes = this.optimized.cancelOrder(cleanId);
    const oDtMs = performance.now() - oT0;
    this.optTotalMs += oDtMs;

    if (!oRes.cancelled && !nOk) {
      throw new EngineValidationError(`Active order "${cleanId}" not found in Lab book.`);
    }

    const identicalBook =
      JSON.stringify(this.naive.getCompactBookState()) ===
      JSON.stringify(this.optimized.getCompactBookState());

    this.eventLog.unshift({
      stepNumber: this.seq,
      event: { type: 'CANCEL', orderId: cleanId },
      priceComparisons: [
        `Cancel ${cleanId}: Optimized used Hash Map node pointer (0 queue scans, ${this.optimized.operationsPerformed - oOpsBefore} ops); Naive scanned ${this.naive.ordersScanned - nScanBefore} array elements.`,
      ],
      trades: [],
      incomingRemainingQty: 0,
      incomingStatus: 'CANCELLED',
      naiveTimeUs: nDtMs * 1000,
      optimizedTimeUs: oDtMs * 1000,
      naiveOrdersScanned: this.naive.ordersScanned - nScanBefore,
      optimizedOrdersScanned: this.optimized.ordersScanned - oScanBefore,
      naiveOps: this.naive.operationsPerformed - nOpsBefore,
      optimizedOps: this.optimized.operationsPerformed - oOpsBefore,
      optimizedRotations: this.optimized.rotations - oRotBefore,
      identicalTrades: true,
      identicalBook,
    });
    if (this.eventLog.length > 40) {
      this.eventLog.length = 40;
    }

    return this.getSnapshot();
  }

  public getSnapshot(): LabSnapshot {
    const nSum = this.naive.getSummary(this.naiveTotalMs, Math.max(1, this.seq));
    const oSum = this.optimized.getSummary(this.optTotalMs, Math.max(1, this.seq));
    const booksIdentical =
      JSON.stringify(nSum.finalBookState) === JSON.stringify(oSum.finalBookState);
    const tradesIdentical =
      nSum.trades.length === oSum.trades.length &&
      nSum.trades.every(
        (t, idx) =>
          t.price === oSum.trades[idx].price &&
          t.quantity === oSum.trades[idx].quantity &&
          t.restingOrderId === oSum.trades[idx].restingOrderId
      );

    return {
      bestBid: this.optimized.getBestBid(),
      bestAsk: this.optimized.getBestAsk(),
      bidTree: this.optimized.bids.serialize(),
      askTree: this.optimized.asks.serialize(),
      bids: this.optimized.getBidLevels(),
      asks: this.optimized.getAskLevels(),
      hashMap: this.optimized.getHashMapView(100),
      naiveMetrics: {
        operationsPerformed: nSum.operationsPerformed,
        ordersScanned: nSum.ordersScanned,
        comparisons: nSum.comparisons,
        totalTimeMs: nSum.totalTimeMs,
        executedTrades: nSum.executedTrades,
        partialFills: nSum.partialFills,
        cancellations: nSum.cancellations,
        remainingOrders: nSum.remainingOrders,
      },
      optimizedMetrics: {
        operationsPerformed: oSum.operationsPerformed,
        ordersScanned: oSum.ordersScanned,
        comparisons: oSum.comparisons,
        rotations: oSum.rotations,
        hashLookups: oSum.hashLookups,
        totalTimeMs: oSum.totalTimeMs,
        executedTrades: oSum.executedTrades,
        partialFills: oSum.partialFills,
        cancellations: oSum.cancellations,
        remainingOrders: oSum.remainingOrders,
      },
      booksIdentical,
      tradesIdentical,
      eventLog: this.eventLog,
    };
  }
}
