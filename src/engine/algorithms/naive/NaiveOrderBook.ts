import {
  EngineRunSummary,
  Order,
  OrderRequest,
  Side,
  Trade,
} from '../../models/types';

/**
 * Naive Limit Order Book using plain unsorted arrays.
 * Uses linear scans for matching (finding best price & earliest sequence)
 * and linear scans for cancellation so its O(N) per-event cost can be compared
 * directly against the AVL Tree + Doubly Linked List + Hash Map implementation.
 */
export class NaiveOrderBook {
  private buyOrders: Order[] = [];
  private sellOrders: Order[] = [];
  private trades: Trade[] = [];
  private sequence = 0;
  private tradeSeq = 0;

  // Performance counters
  public operationsPerformed = 0;
  public ordersScanned = 0;
  public comparisons = 0;
  public insertTimeMs = 0;
  public matchTimeMs = 0;
  public cancelTimeMs = 0;
  public insertCount = 0;
  public matchCount = 0;
  public cancelAttemptCount = 0;
  public partialFills = 0;
  public cancellations = 0;
  public maxActiveOrders = 0;

  private readonly trackHistory: boolean;
  private readonly onTrade?: (
    buyOrderId: string,
    sellOrderId: string,
    price: number,
    quantity: number,
    aggressorSide: Side,
    restingOrderId: string,
    sequence: number
  ) => void;

  constructor(options?: {
    trackHistory?: boolean;
    onTrade?: (
      buyOrderId: string,
      sellOrderId: string,
      price: number,
      quantity: number,
      aggressorSide: Side,
      restingOrderId: string,
      sequence: number
    ) => void;
  }) {
    this.trackHistory = options?.trackHistory ?? true;
    this.onTrade = options?.onTrade;
  }

  public reset(): void {
    this.buyOrders = [];
    this.sellOrders = [];
    this.trades = [];
    this.sequence = 0;
    this.tradeSeq = 0;
    this.operationsPerformed = 0;
    this.ordersScanned = 0;
    this.comparisons = 0;
    this.insertTimeMs = 0;
    this.matchTimeMs = 0;
    this.cancelTimeMs = 0;
    this.insertCount = 0;
    this.matchCount = 0;
    this.cancelAttemptCount = 0;
    this.partialFills = 0;
    this.cancellations = 0;
    this.maxActiveOrders = 0;
  }

  private findBestRestingIndex(side: Side): number {
    const arr = side === 'BUY' ? this.buyOrders : this.sellOrders;
    if (arr.length === 0) return -1;

    let bestIdx = 0;
    this.ordersScanned += 1;
    this.operationsPerformed += 1;

    for (let i = 1; i < arr.length; i++) {
      this.ordersScanned += 1;
      this.operationsPerformed += 1;
      this.comparisons += 1;

      const candidate = arr[i];
      const best = arr[bestIdx];

      if (side === 'BUY') {
        // Highest price wins; earliest sequence breaks ties (FIFO)
        if (
          candidate.price > best.price ||
          (candidate.price === best.price && candidate.sequence < best.sequence)
        ) {
          bestIdx = i;
        }
      } else {
        // Lowest price wins; earliest sequence breaks ties (FIFO)
        if (
          candidate.price < best.price ||
          (candidate.price === best.price && candidate.sequence < best.sequence)
        ) {
          bestIdx = i;
        }
      }
    }

    return bestIdx;
  }

  public placeOrder(req: OrderRequest): { order: Order; trades: Trade[] } {
    this.sequence += 1;
    const now = this.trackHistory ? Date.now() : 0;
    const incoming: Order = {
      orderId: req.orderId,
      side: req.side,
      price: req.price,
      quantity: req.quantity,
      remainingQty: req.quantity,
      status: 'ACTIVE',
      sequence: this.sequence,
      timestamp: now,
    };

    const executed: Trade[] | null = this.trackHistory ? [] : null;
    const oppSide: Side = incoming.side === 'BUY' ? 'SELL' : 'BUY';
    const oppArray = oppSide === 'BUY' ? this.buyOrders : this.sellOrders;
    let tradedAny = false;

    const matchStart = performance.now();
    this.matchCount += 1;
    while (incoming.remainingQty > 0 && oppArray.length > 0) {
      const bestIdx = this.findBestRestingIndex(oppSide);
      if (bestIdx === -1) break;

      const resting = oppArray[bestIdx];
      this.comparisons += 1;
      this.operationsPerformed += 1;

      const crosses =
        incoming.side === 'BUY'
          ? incoming.price >= resting.price
          : incoming.price <= resting.price;

      if (!crosses) {
        break;
      }

      tradedAny = true;
      const tradeQty =
        incoming.remainingQty < resting.remainingQty
          ? incoming.remainingQty
          : resting.remainingQty;

      incoming.remainingQty -= tradeQty;
      resting.remainingQty -= tradeQty;
      this.tradeSeq += 1;

      if (this.onTrade) {
        this.onTrade(
          incoming.side === 'BUY' ? incoming.orderId : resting.orderId,
          incoming.side === 'SELL' ? incoming.orderId : resting.orderId,
          resting.price,
          tradeQty,
          incoming.side,
          resting.orderId,
          this.tradeSeq
        );
      }

      if (executed) {
        const trade: Trade = {
          tradeId: `T-${this.tradeSeq}`,
          buyOrderId: incoming.side === 'BUY' ? incoming.orderId : resting.orderId,
          sellOrderId: incoming.side === 'SELL' ? incoming.orderId : resting.orderId,
          price: resting.price, // Strictly resting order's price
          quantity: tradeQty,
          aggressorSide: incoming.side,
          restingOrderId: resting.orderId,
          sequence: this.tradeSeq,
          timestamp: now,
        };
        this.trades.push(trade);
        executed.push(trade);
      }

      if (resting.remainingQty === 0) {
        resting.status = 'FILLED';
        // Remove resting order via array splice (O(N))
        oppArray.splice(bestIdx, 1);
        this.operationsPerformed += oppArray.length - bestIdx + 1;
      } else {
        resting.status = 'PARTIAL';
        this.partialFills += 1;
      }
    }

    if (tradedAny) {
      if (incoming.remainingQty === 0) {
        incoming.status = 'FILLED';
      } else {
        incoming.status = 'PARTIAL';
        this.partialFills += 1;
      }
    }
    this.matchTimeMs += performance.now() - matchStart;

    if (incoming.remainingQty > 0) {
      const insertStart = performance.now();
      this.insertCount += 1;
      const ownArray = incoming.side === 'BUY' ? this.buyOrders : this.sellOrders;
      ownArray.push(incoming);
      const totalActive = this.buyOrders.length + this.sellOrders.length;
      if (totalActive > this.maxActiveOrders) this.maxActiveOrders = totalActive;
      this.operationsPerformed += 1;
      this.insertTimeMs += performance.now() - insertStart;
    }

    return { order: incoming, trades: executed ?? [] };
  }

  public cancelOrder(orderId: string): boolean {
    const cancelStart = performance.now();
    this.cancelAttemptCount += 1;

    // Linear search buy array
    for (let i = 0; i < this.buyOrders.length; i++) {
      this.ordersScanned += 1;
      this.operationsPerformed += 1;
      this.comparisons += 1;
      if (this.buyOrders[i].orderId === orderId) {
        this.buyOrders[i].status = 'CANCELLED';
        this.buyOrders.splice(i, 1);
        this.operationsPerformed += this.buyOrders.length - i + 1;
        this.cancellations += 1;
        this.cancelTimeMs += performance.now() - cancelStart;
        return true;
      }
    }

    // Linear search sell array
    for (let i = 0; i < this.sellOrders.length; i++) {
      this.ordersScanned += 1;
      this.operationsPerformed += 1;
      this.comparisons += 1;
      if (this.sellOrders[i].orderId === orderId) {
        this.sellOrders[i].status = 'CANCELLED';
        this.sellOrders.splice(i, 1);
        this.operationsPerformed += this.sellOrders.length - i + 1;
        this.cancellations += 1;
        this.cancelTimeMs += performance.now() - cancelStart;
        return true;
      }
    }

    this.cancelTimeMs += performance.now() - cancelStart;
    return false;
  }

  public getBestBid(): number | null {
    if (this.buyOrders.length === 0) return null;
    let best = this.buyOrders[0].price;
    for (let i = 1; i < this.buyOrders.length; i++) {
      if (this.buyOrders[i].price > best) best = this.buyOrders[i].price;
    }
    return best;
  }

  public getBestAsk(): number | null {
    if (this.sellOrders.length === 0) return null;
    let best = this.sellOrders[0].price;
    for (let i = 1; i < this.sellOrders.length; i++) {
      if (this.sellOrders[i].price < best) best = this.sellOrders[i].price;
    }
    return best;
  }

  public getCompactBookState() {
    const groupByPrice = (orders: Order[], descending: boolean) => {
      const grouped: Record<number, Array<{ orderId: string; remainingQty: number; sequence: number }>> = {};
      for (const o of orders) {
        if (!grouped[o.price]) grouped[o.price] = [];
        grouped[o.price].push({ orderId: o.orderId, remainingQty: o.remainingQty, sequence: o.sequence });
      }
      const prices = Object.keys(grouped)
        .map(Number)
        .sort((a, b) => (descending ? b - a : a - b));
      return prices.map((price) => ({
        price,
        orders: grouped[price].sort((a, b) => a.sequence - b.sequence),
      }));
    };

    return {
      bids: groupByPrice(this.buyOrders, true),
      asks: groupByPrice(this.sellOrders, false),
    };
  }

  public getTradeCount(): number {
    return this.tradeSeq;
  }

  public getActiveOrderCount(): number {
    return this.buyOrders.length + this.sellOrders.length;
  }

  public getSummary(totalTimeMs: number, eventCount: number): EngineRunSummary {
    return {
      implementation: 'NAIVE',
      totalTimeMs,
      avgLatencyUs: eventCount > 0 ? (totalTimeMs * 1000) / eventCount : 0,
      insertTimeMs: this.insertTimeMs,
      matchTimeMs: this.matchTimeMs,
      cancelTimeMs: this.cancelTimeMs,
      operationsPerformed: this.operationsPerformed,
      ordersScanned: this.ordersScanned,
      comparisons: this.comparisons,
      rotations: 0,
      hashLookups: 0,
      executedTrades: this.tradeSeq,
      partialFills: this.partialFills,
      cancellations: this.cancellations,
      finalBestBid: this.getBestBid(),
      finalBestAsk: this.getBestAsk(),
      remainingOrders: this.buyOrders.length + this.sellOrders.length,
      trades: this.trackHistory ? this.trades : [],
      finalBookState: this.getCompactBookState(),
    };
  }
}
