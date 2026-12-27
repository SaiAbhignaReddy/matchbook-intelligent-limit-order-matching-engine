
import { NaiveOrderBook } from '../../algorithms/naive/NaiveOrderBook';
import { OptimizedOrderBook } from '../../algorithms/optimized/OptimizedOrderBook';

import {
  AlgorithmStep,
  CancelResult,
  ComparisonResult,
  EngineEvent,
  ExecutionResult,
  Order,
  OrderBookSnapshot,
  OrderRequest,
  Trade,
} from '../../models/types';

export class EngineValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EngineValidationError';
  }
}

export class MatchingEngine {
  private readonly book = new OptimizedOrderBook({
    enableTrace: true,
    trackHistory: true,
    maxHashMapSnapshot: 80,
  });

  private readonly allOrders = new Map<string, Order>();
  private readonly allTrades: Trade[] = [];
  private recentSteps: AlgorithmStep[] = [];
  private readonly maxRecentSteps = 120;
  private readonly maxTradesReturned = 300;
  private readonly maxOrdersReturned = 400;
  private lastUpdated = Date.now();

  public validateOrderRequest(req: OrderRequest): void {
    if (!req || typeof req !== 'object') {
      throw new EngineValidationError('Invalid order payload.');
    }

    const orderId = String(req.orderId ?? '').trim();

    if (!orderId || orderId.length > 48) {
      throw new EngineValidationError(
        'Order ID must be between 1 and 48 characters.'
      );
    }

    if (!/^[A-Za-z0-9._-]+$/.test(orderId)) {
      throw new EngineValidationError(
        'Order ID may only contain letters, numbers, dots, underscores, and hyphens.'
      );
    }

    if (this.allOrders.has(orderId)) {
      throw new EngineValidationError(
        `Order ID "${orderId}" already exists. Provide a unique order ID.`
      );
    }

    if (req.side !== 'BUY' && req.side !== 'SELL') {
      throw new EngineValidationError('Side must be BUY or SELL.');
    }

    if (
      typeof req.price !== 'number' ||
      !Number.isInteger(req.price) ||
      req.price <= 0 ||
      req.price > 1_000_000_000
    ) {
      throw new EngineValidationError(
        'Price must be a positive integer up to 1,000,000,000.'
      );
    }

    if (
      typeof req.quantity !== 'number' ||
      !Number.isInteger(req.quantity) ||
      req.quantity <= 0 ||
      req.quantity > 1_000_000_000
    ) {
      throw new EngineValidationError(
        'Quantity must be a positive integer up to 1,000,000,000.'
      );
    }
  }

  public submitOrder(req: OrderRequest): ExecutionResult {
    const cleanReq: OrderRequest = {
      orderId: String(req.orderId ?? '').trim(),
      side: req.side,
      price: Number(req.price),
      quantity: Number(req.quantity),
    };

    this.validateOrderRequest(cleanReq);

    const result = this.book.placeOrder(cleanReq);

    this.allOrders.set(result.order.orderId, result.order);

    for (const trade of result.trades) {
      this.allTrades.push(trade);
    }

    this.appendSteps(result.steps);
    this.lastUpdated = Date.now();

    return result;
  }

  public cancelOrder(orderId: string): CancelResult {
    const cleanId = String(orderId ?? '').trim();

    if (!cleanId) {
      throw new EngineValidationError(
        'Order ID is required to cancel an order.'
      );
    }

    const result = this.book.cancelOrder(cleanId);

    if (!result.cancelled) {
      throw new EngineValidationError(
        `Active order "${cleanId}" was not found in the order book.`
      );
    }

    this.appendSteps(result.steps);
    this.lastUpdated = Date.now();

    return result;
  }

  public reset(): void {
    this.book.reset();
    this.allOrders.clear();
    this.allTrades.length = 0;
    this.recentSteps = [];
    this.lastUpdated = Date.now();
  }

  private appendSteps(steps: AlgorithmStep[]): void {
    if (steps.length === 0) return;

    this.recentSteps = [...this.recentSteps, ...steps];

    if (this.recentSteps.length > this.maxRecentSteps) {
      this.recentSteps = this.recentSteps.slice(
        this.recentSteps.length - this.maxRecentSteps
      );
    }
  }

  public getSnapshot(): OrderBookSnapshot {
    const bestBid = this.book.getBestBid();
    const bestAsk = this.book.getBestAsk();
    const spread = this.book.getSpread();
    const { buyCount, sellCount } = this.book.getSideCounts();

    const ordersArr = Array.from(this.allOrders.values());

    let completedCount = 0;
    let partialOrderCount = 0;
    let cancelledCount = 0;

    for (const o of ordersArr) {
      if (o.status === 'FILLED') completedCount += 1;
      else if (o.status === 'PARTIAL') partialOrderCount += 1;
      else if (o.status === 'CANCELLED') cancelledCount += 1;
    }

    let totalTradedVolume = 0;

    for (const t of this.allTrades) {
      totalTradedVolume += t.quantity;
    }

    const recentOrders = ordersArr
      .slice(-this.maxOrdersReturned)
      .reverse();

    const recentTrades = this.allTrades
      .slice(-this.maxTradesReturned)
      .reverse();

    return {
      bids: this.book.getBidLevels(),
      asks: this.book.getAskLevels(),
      bestBid,
      bestAsk,
      spread,
      orders: recentOrders,
      trades: recentTrades,

      metrics: {
        operationsPerformed: this.book.operationsPerformed,
        ordersScanned: this.book.ordersScanned,
        comparisons: this.book.comparisons,
        rotations: this.book.rotations,
        hashLookups: this.book.hashLookups,
        bestBid,
        bestAsk,
        spread,
        activeOrderCount: buyCount + sellCount,
        activeBuyCount: buyCount,
        activeSellCount: sellCount,
        bidPriceLevels: this.book.bids.size,
        askPriceLevels: this.book.asks.size,
        totalExecutedTrades: this.allTrades.length,
        totalTradedVolume,
        partialFillCount: partialOrderCount,
        cancelledCount,
        completedCount,
      },

      bidTree: this.book.bids.serialize(),
      askTree: this.book.asks.serialize(),
      hashMap: this.book.getHashMapView(80),
      recentSteps: this.recentSteps.slice(-60),
      lastUpdated: this.lastUpdated,
    };
  }

  public getVisualizerSnapshot() {
    return {
      bidTree: this.book.bids.serialize(),
      askTree: this.book.asks.serialize(),
      hashMap: this.book.getHashMapView(80),
      bestBid: this.book.getBestBid(),
      bestAsk: this.book.getBestAsk(),
      rotations: this.book.rotations,
      recentSteps: this.recentSteps.slice(-60),
      lastUpdated: this.lastUpdated,
    };
  }

  /**
   * Compare one BUY order and one SELL order
   * using identical sample books.
   *
   * Execution order:
   * 1. BUY order
   * 2. SELL order
   */
  public static compareSingleOrder(
    buyOrder: OrderRequest,
    sellOrder: OrderRequest
  ) {
    const sampleOrders: OrderRequest[] = [
      { orderId: 'B-1001', side: 'BUY', price: 1000, quantity: 50 },
      { orderId: 'B-1002', side: 'BUY', price: 998, quantity: 80 },
      { orderId: 'B-1003', side: 'BUY', price: 995, quantity: 120 },
      { orderId: 'B-1004', side: 'BUY', price: 1000, quantity: 35 },
      { orderId: 'B-1005', side: 'BUY', price: 992, quantity: 60 },
      { orderId: 'B-1006', side: 'BUY', price: 998, quantity: 40 },
      { orderId: 'B-1007', side: 'BUY', price: 997, quantity: 75 },
      { orderId: 'S-2001', side: 'SELL', price: 1002, quantity: 45 },
      { orderId: 'S-2002', side: 'SELL', price: 1005, quantity: 90 },
      { orderId: 'S-2003', side: 'SELL', price: 1008, quantity: 110 },
      { orderId: 'S-2004', side: 'SELL', price: 1002, quantity: 60 },
      { orderId: 'S-2005', side: 'SELL', price: 1004, quantity: 30 },
      { orderId: 'S-2006', side: 'SELL', price: 1010, quantity: 150 },
    ];

    const validateComparisonOrder = (
      req: OrderRequest,
      expectedSide: 'BUY' | 'SELL'
    ): OrderRequest => {
      if (!req || typeof req !== 'object') {
        throw new EngineValidationError(
          `Invalid ${expectedSide} order payload.`
        );
      }

      const orderId = String(req.orderId ?? '').trim();

      if (
        !orderId ||
        orderId.length > 48 ||
        !/^[A-Za-z0-9._-]+$/.test(orderId)
      ) {
        throw new EngineValidationError(
          `${expectedSide} Order ID must contain 1 to 48 valid characters.`
        );
      }

      if (req.side !== expectedSide) {
        throw new EngineValidationError(
          `The first order must be BUY and the second order must be SELL.`
        );
      }

      if (
        typeof req.price !== 'number' ||
        !Number.isInteger(req.price) ||
        req.price <= 0 ||
        req.price > 1_000_000_000
      ) {
        throw new EngineValidationError(
          `${expectedSide} price must be a positive integer up to 1,000,000,000.`
        );
      }

      if (
        typeof req.quantity !== 'number' ||
        !Number.isInteger(req.quantity) ||
        req.quantity <= 0 ||
        req.quantity > 1_000_000_000
      ) {
        throw new EngineValidationError(
          `${expectedSide} quantity must be a positive integer up to 1,000,000,000.`
        );
      }

      if (sampleOrders.some(order => order.orderId === orderId)) {
        throw new EngineValidationError(
          `Order ID "${orderId}" already exists in the sample book.`
        );
      }

      return {
        orderId,
        side: expectedSide,
        price: req.price,
        quantity: req.quantity,
      };
    };

    const cleanBuyOrder = validateComparisonOrder(buyOrder, 'BUY');
    const cleanSellOrder = validateComparisonOrder(sellOrder, 'SELL');

    if (cleanBuyOrder.orderId === cleanSellOrder.orderId) {
      throw new EngineValidationError(
        'BUY and SELL orders must have different Order IDs.'
      );
    }

    const naive = new NaiveOrderBook({ trackHistory: true });

    const optimized = new OptimizedOrderBook({
      enableTrace: true,
      trackHistory: true,
    });

    // Load identical sample orders into both algorithms.
    for (const order of sampleOrders) {
      naive.placeOrder({ ...order });
      optimized.placeOrder({ ...order });
    }

    // Execute BUY first, then SELL in the Naive algorithm.
    const naiveStart = performance.now();

    const naiveBuyResult = naive.placeOrder({
      ...cleanBuyOrder,
    });

    const naiveSellResult = naive.placeOrder({
      ...cleanSellOrder,
    });

    const naiveTimeMs = performance.now() - naiveStart;

    // Execute the same BUY and SELL sequence in the Optimized algorithm.
    const optimizedStart = performance.now();

    const optimizedBuyResult = optimized.placeOrder({
      ...cleanBuyOrder,
    });

    const optimizedSellResult = optimized.placeOrder({
      ...cleanSellOrder,
    });

    const optimizedTimeMs = performance.now() - optimizedStart;

    const naiveResults = [
      {
        order: cleanBuyOrder,
        result: naiveBuyResult,
        trades: naiveBuyResult.trades,
        filledQty:
          cleanBuyOrder.quantity - naiveBuyResult.order.remainingQty,
        remainingQty: naiveBuyResult.order.remainingQty,
      },
      {
        order: cleanSellOrder,
        result: naiveSellResult,
        trades: naiveSellResult.trades,
        filledQty:
          cleanSellOrder.quantity - naiveSellResult.order.remainingQty,
        remainingQty: naiveSellResult.order.remainingQty,
      },
    ];

    const optimizedResults = [
      {
        order: cleanBuyOrder,
        result: optimizedBuyResult,
        trades: optimizedBuyResult.trades,
        filledQty: optimizedBuyResult.filledQty,
        remainingQty: optimizedBuyResult.remainingQty,
      },
      {
        order: cleanSellOrder,
        result: optimizedSellResult,
        trades: optimizedSellResult.trades,
        filledQty: optimizedSellResult.filledQty,
        remainingQty: optimizedSellResult.remainingQty,
      },
    ];

    const naiveTrades = [
      ...naiveBuyResult.trades,
      ...naiveSellResult.trades,
    ];

    const optimizedTrades = [
      ...optimizedBuyResult.trades,
      ...optimizedSellResult.trades,
    ];

    const normalizeTrades = (trades: Trade[]) =>
      trades.map(trade => ({
        buyOrderId: trade.buyOrderId,
        sellOrderId: trade.sellOrderId,
        price: trade.price,
        quantity: trade.quantity,
        restingOrderId: trade.restingOrderId,
      }));

    const normalizedNaiveTrades = normalizeTrades(naiveTrades);
    const normalizedOptimizedTrades = normalizeTrades(optimizedTrades);

    const tradesIdentical =
      JSON.stringify(normalizedNaiveTrades) ===
      JSON.stringify(normalizedOptimizedTrades);

    const naiveBook = naive.getCompactBookState();
    const optimizedBook = optimized.getCompactBookState();

    const bookStateIdentical =
      JSON.stringify(naiveBook) === JSON.stringify(optimizedBook);

    const naiveFilledQty = naiveResults.reduce(
      (total, item) => total + item.filledQty,
      0
    );

    const optimizedFilledQty = optimizedResults.reduce(
      (total, item) => total + item.filledQty,
      0
    );

    const naiveRemainingQty = naiveResults.reduce(
      (total, item) => total + item.remainingQty,
      0
    );

    const optimizedRemainingQty = optimizedResults.reduce(
      (total, item) => total + item.remainingQty,
      0
    );

    const individualResultsIdentical = naiveResults.every(
      (item, index) =>
        item.filledQty === optimizedResults[index].filledQty &&
        item.remainingQty === optimizedResults[index].remainingQty
    );

    const resultsIdentical =
      tradesIdentical &&
      bookStateIdentical &&
      individualResultsIdentical &&
      naiveFilledQty === optimizedFilledQty &&
      naiveRemainingQty === optimizedRemainingQty;

    return {
      orders: {
        buy: cleanBuyOrder,
        sell: cleanSellOrder,
      },

      naive: {
        results: naiveResults,
        trades: naiveTrades,
        filledQty: naiveFilledQty,
        remainingQty: naiveRemainingQty,
        executionTimeMs: Number(naiveTimeMs.toFixed(4)),
        operationsPerformed: naive.operationsPerformed,
        ordersScanned: naive.ordersScanned,
        rotations: 0,
        finalBookState: naiveBook,
      },

      optimized: {
        results: optimizedResults,
        trades: optimizedTrades,
        filledQty: optimizedFilledQty,
        remainingQty: optimizedRemainingQty,
        executionTimeMs: Number(optimizedTimeMs.toFixed(4)),
        operationsPerformed: optimized.operationsPerformed,
        ordersScanned: optimized.ordersScanned,
        rotations: optimized.rotations,
        steps: [
          ...optimizedBuyResult.steps,
          ...optimizedSellResult.steps,
        ],
        finalBookState: optimizedBook,
      },

      tradesIdentical,
      bookStateIdentical,
      resultsIdentical,
    };
  }

  /**
   * Existing bulk benchmark comparison.
   */
  public static compareImplementations(
    events: EngineEvent[],
    seed: number
  ): ComparisonResult {
    const naive = new NaiveOrderBook({ trackHistory: true });

    const optimized = new OptimizedOrderBook({
      enableTrace: false,
      trackHistory: true,
    });

    const naiveStart = performance.now();

    for (const ev of events) {
      if (ev.type === 'PLACE') {
        naive.placeOrder(ev);
      } else {
        naive.cancelOrder(ev.orderId);
      }
    }

    const naiveTotalMs = performance.now() - naiveStart;

    const optStart = performance.now();

    for (const ev of events) {
      if (ev.type === 'PLACE') {
        optimized.placeOrder(ev);
      } else {
        optimized.cancelOrder(ev.orderId);
      }
    }

    const optTotalMs = performance.now() - optStart;

    const naiveSummary = naive.getSummary(naiveTotalMs, events.length);
    const optSummary = optimized.getSummary(optTotalMs, events.length);

    let tradesIdentical =
      naiveSummary.trades.length === optSummary.trades.length;

    let mismatchReason: string | null = null;

    if (!tradesIdentical) {
      mismatchReason =
        `Trade count mismatch: Naive=${naiveSummary.trades.length}, ` +
        `Optimized=${optSummary.trades.length}`;
    } else {
      for (let i = 0; i < naiveSummary.trades.length; i++) {
        const a = naiveSummary.trades[i];
        const b = optSummary.trades[i];

        if (
          a.buyOrderId !== b.buyOrderId ||
          a.sellOrderId !== b.sellOrderId ||
          a.price !== b.price ||
          a.quantity !== b.quantity ||
          a.restingOrderId !== b.restingOrderId
        ) {
          tradesIdentical = false;

          mismatchReason =
            `Trade #${i + 1} differs: Naive(${a.buyOrderId}/${a.sellOrderId} ` +
            `${a.quantity}@${a.price}) vs Opt(${b.buyOrderId}/${b.sellOrderId} ` +
            `${b.quantity}@${b.price})`;

          break;
        }
      }
    }

    const naiveBookJson = JSON.stringify(
      naiveSummary.finalBookState
    );

    const optBookJson = JSON.stringify(
      optSummary.finalBookState
    );

    const bookStateIdentical = naiveBookJson === optBookJson;

    if (!bookStateIdentical && !mismatchReason) {
      mismatchReason =
        'Final order-book price levels or FIFO order sequences differ.';
    }

    const speedupFactor =
      optTotalMs > 0 ? naiveTotalMs / optTotalMs : 1;

    const operationsReductionPct =
      naiveSummary.operationsPerformed > 0
        ? ((naiveSummary.operationsPerformed -
            optSummary.operationsPerformed) /
            naiveSummary.operationsPerformed) *
          100
        : 0;

    return {
      eventCount: events.length,
      seed,
      naive: naiveSummary,
      optimized: optSummary,
      speedupFactor,
      operationsReductionPct,
      tradesIdentical,
      bookStateIdentical,
      mismatchReason,
    };
  }
}
