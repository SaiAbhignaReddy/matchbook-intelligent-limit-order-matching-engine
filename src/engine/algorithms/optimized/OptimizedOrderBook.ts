
import {
  AlgorithmStep,
  CancelResult,
  EngineRunSummary,
  ExecutionResult,
  HashMapEntryView,
  Order,
  OrderRequest,
  PriceLevelSummary,
  Side,
  Trade,
} from '../../models/types';

import {
  AVLTree,
  AVLRotationEvent,
} from '../../data-structures/AVLTree/AVLTree';

import {
  FIFOQueue,
  OrderQueueNode,
} from '../../data-structures/FIFOQueue/FIFOQueue';

interface ActiveOrderEntry {
  order: Order;
  queue: FIFOQueue;
  node: OrderQueueNode;
}

interface OptimizedOptions {
  enableTrace?: boolean;
  trackHistory?: boolean;
  maxHashMapSnapshot?: number;
  onTrade?: (
    buyOrderId: string,
    sellOrderId: string,
    price: number,
    quantity: number,
    aggressorSide: Side,
    restingOrderId: string,
    sequence: number
  ) => void;
}

export class OptimizedOrderBook {
  public readonly bids = new AVLTree();
  public readonly asks = new AVLTree();

  private readonly orderMap = new Map<string, ActiveOrderEntry>();
  private readonly trades: Trade[] = [];

  private sequence = 0;
  private tradeSeq = 0;
  private stepSeq = 0;

  private readonly enableTrace: boolean;
  private readonly trackHistory: boolean;
  private readonly maxHashMapSnapshot: number;
  private readonly onTrade?: OptimizedOptions['onTrade'];

  public operationsPerformed = 0;
  public ordersScanned = 0;
  public comparisons = 0;
  public rotations = 0;
  public hashLookups = 0;

  public insertTimeMs = 0;
  public matchTimeMs = 0;
  public cancelTimeMs = 0;

  public insertCount = 0;
  public matchCount = 0;
  public cancelAttemptCount = 0;
  public partialFills = 0;
  public cancellations = 0;
  public maxActiveOrders = 0;

  constructor(options?: OptimizedOptions) {
    this.enableTrace = options?.enableTrace ?? false;
    this.trackHistory = options?.trackHistory ?? true;
    this.maxHashMapSnapshot = options?.maxHashMapSnapshot ?? 80;
    this.onTrade = options?.onTrade;
  }

  public reset(): void {
    this.bids.clear();
    this.asks.clear();
    this.orderMap.clear();
    this.trades.length = 0;

    this.sequence = 0;
    this.tradeSeq = 0;
    this.stepSeq = 0;

    this.operationsPerformed = 0;
    this.ordersScanned = 0;
    this.comparisons = 0;
    this.rotations = 0;
    this.hashLookups = 0;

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

  private getTree(side: Side): AVLTree {
    return side === 'BUY' ? this.bids : this.asks;
  }

  private getBestNode(side: Side) {
    const tree = this.getTree(side);

    return side === 'BUY'
      ? tree.getMaxNode(this)
      : tree.getMinNode(this);
  }

  public getBestBid(): number | null {
    return this.bids.getMaxNode()?.key ?? null;
  }

  public getBestAsk(): number | null {
    return this.asks.getMinNode()?.key ?? null;
  }

  public getSpread(): number | null {
    const bid = this.getBestBid();
    const ask = this.getBestAsk();

    if (bid === null || ask === null) return null;

    return ask - bid;
  }

  public getSideCounts(): {
    buyCount: number;
    sellCount: number;
  } {
    let buyCount = 0;
    let sellCount = 0;

    for (const level of this.bids.inOrderDescending()) {
      buyCount += level.orderCount;
    }

    for (const level of this.asks.inOrderAscending()) {
      sellCount += level.orderCount;
    }

    return { buyCount, sellCount };
  }

  public getBidLevels(): PriceLevelSummary[] {
    return this.bids.inOrderDescending();
  }

  public getAskLevels(): PriceLevelSummary[] {
    return this.asks.inOrderAscending();
  }

  private recordStep(
    type: AlgorithmStep['type'],
    side: Side | 'BOTH',
    title: string,
    detail: string,
    extra?: {
      price?: number;
      orderId?: string;
      qty?: number;
      rotationNodes?: number[];
    }
  ): AlgorithmStep[] {
    if (!this.enableTrace) return [];

    const step: AlgorithmStep = {
      id: ++this.stepSeq,
      type,
      side,
      title,
      detail,
      ...extra,
      snapshotAfter: {
        bidTree: this.bids.serialize(),
        askTree: this.asks.serialize(),
        hashMap: this.getHashMapView(this.maxHashMapSnapshot),
        bestBid: this.getBestBid(),
        bestAsk: this.getBestAsk(),
      },
    };

    return [step];
  }

  private handleRotation(
    event: AVLRotationEvent,
    side: Side,
    steps: AlgorithmStep[]
  ): void {
    this.rotations += 1;

    steps.push(
      ...this.recordStep(
        event.type,
        side,
        `${event.type} AVL Rotation`,
        event.detail,
        {
          price: event.pivotPrice,
          rotationNodes: event.affectedPrices,
        }
      )
    );
  }

  private insertRestingOrder(
    order: Order,
    steps: AlgorithmStep[]
  ): void {
    const tree = this.getTree(order.side);

    const { queue, created } = tree.getOrInsert(
      order.price,
      this,
      (event) => this.handleRotation(event, order.side, steps)
    );

    if (created) {
      steps.push(
        ...this.recordStep(
          'INSERT_NODE',
          order.side,
          'New Price Level Created',
          `Created AVL Tree node at price ${order.price}.`,
          { price: order.price }
        )
      );
    }

    const node = queue.enqueue(order);

    this.operationsPerformed += 1;

    steps.push(
      ...this.recordStep(
        'ENQUEUE_ORDER',
        order.side,
        'Order Added to FIFO Queue',
        `Order ${order.orderId} added at position ${queue.size - 1}.`,
        {
          orderId: order.orderId,
          price: order.price,
          qty: order.remainingQty,
        }
      )
    );

    this.orderMap.set(order.orderId, {
      order,
      queue,
      node,
    });

    this.hashLookups += 1;
    this.operationsPerformed += 1;

    steps.push(
      ...this.recordStep(
        'HASH_SET',
        order.side,
        'Hash Map Updated',
        `Stored direct reference for order ${order.orderId}.`,
        {
          orderId: order.orderId,
          price: order.price,
        }
      )
    );
  }

  public placeOrder(req: OrderRequest): ExecutionResult {
    const operationStart = performance.now();

    const initialOperations = this.operationsPerformed;
    const initialScanned = this.ordersScanned;
    const initialRotations = this.rotations;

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

    const executed: Trade[] = [];
    const steps: AlgorithmStep[] = [];

    steps.push(
      ...this.recordStep(
        'ORDER_RECEIVED',
        incoming.side,
        'New Order Received',
        `${incoming.side} order ${incoming.orderId} received at ${incoming.price} for quantity ${incoming.quantity}.`,
        {
          orderId: incoming.orderId,
          price: incoming.price,
          qty: incoming.quantity,
        }
      )
    );

    const oppositeSide: Side =
      incoming.side === 'BUY' ? 'SELL' : 'BUY';

    const oppositeTree = this.getTree(oppositeSide);

    let tradedAny = false;

    const matchStart = performance.now();
    this.matchCount += 1;

    while (incoming.remainingQty > 0) {
      const bestNode = this.getBestNode(oppositeSide);

      if (!bestNode) break;

      const bestPrice = bestNode.key;

      steps.push(
        ...this.recordStep(
          'SEARCH_BEST',
          oppositeSide,
          'Best Opposite Price Found',
          `Best available ${oppositeSide} price is ${bestPrice}.`,
          { price: bestPrice }
        )
      );

      const crosses =
        incoming.side === 'BUY'
          ? incoming.price >= bestPrice
          : incoming.price <= bestPrice;

      this.comparisons += 1;
      this.operationsPerformed += 1;

      if (!crosses) break;

      const restingNode = bestNode.queue.peek();

      if (!restingNode) break;

      const resting = restingNode.order;

      this.ordersScanned += 1;
      this.operationsPerformed += 1;

      const tradeQty = Math.min(
        incoming.remainingQty,
        resting.remainingQty
      );

      incoming.remainingQty -= tradeQty;
      resting.remainingQty -= tradeQty;

      bestNode.queue.reduceQty(tradeQty);

      this.tradeSeq += 1;
      tradedAny = true;

      const trade: Trade = {
        tradeId: `T-${this.tradeSeq}`,
        buyOrderId:
          incoming.side === 'BUY'
            ? incoming.orderId
            : resting.orderId,
        sellOrderId:
          incoming.side === 'SELL'
            ? incoming.orderId
            : resting.orderId,
        price: resting.price,
        quantity: tradeQty,
        aggressorSide: incoming.side,
        restingOrderId: resting.orderId,
        sequence: this.tradeSeq,
        timestamp: now,
      };

      if (this.trackHistory) {
        executed.push(trade);
        this.trades.push(trade);
      }

      this.onTrade?.(
        trade.buyOrderId,
        trade.sellOrderId,
        trade.price,
        trade.quantity,
        trade.aggressorSide,
        trade.restingOrderId,
        trade.sequence
      );

      if (resting.remainingQty === 0) {
        resting.status = 'FILLED';

        bestNode.queue.dequeue();

        this.orderMap.delete(resting.orderId);

        this.hashLookups += 1;
        this.operationsPerformed += 1;

        steps.push(
          ...this.recordStep(
            'DEQUEUE_ORDER',
            oppositeSide,
            'Resting Order Fully Filled',
            `Order ${resting.orderId} has been completely filled and removed from its FIFO queue.`,
            {
              orderId: resting.orderId,
              price: resting.price,
              qty: tradeQty,
            }
          )
        );

        steps.push(
          ...this.recordStep(
            'HASH_DELETE',
            oppositeSide,
            'Hash Map Entry Removed',
            `Removed completed order ${resting.orderId} from the Hash Map.`,
            { orderId: resting.orderId }
          )
        );

        if (bestNode.queue.isEmpty()) {
          oppositeTree.delete(
            bestPrice,
            this,
            (event) =>
              this.handleRotation(event, oppositeSide, steps)
          );

          steps.push(
            ...this.recordStep(
              'DELETE_NODE',
              oppositeSide,
              'Empty Price Level Deleted',
              `Removed AVL Tree node at price ${bestPrice}.`,
              { price: bestPrice }
            )
          );

          steps.push(
            ...this.recordStep(
              'LEVEL_REMOVED',
              oppositeSide,
              'Price Level Removed',
              `Price level ${bestPrice} no longer has active orders.`,
              { price: bestPrice }
            )
          );
        }

        steps.push(
          ...this.recordStep(
            'MATCH_FILL',
            incoming.side,
            'Order Fully Matched at Price Level',
            `Executed ${tradeQty} units against ${resting.orderId} at price ${trade.price}.`,
            {
              orderId: incoming.orderId,
              price: trade.price,
              qty: tradeQty,
            }
          )
        );
      } else {
        resting.status = 'PARTIAL';
        this.partialFills += 1;

        steps.push(
          ...this.recordStep(
            'MATCH_PARTIAL',
            incoming.side,
            'Partial Fill',
            `Executed ${tradeQty} units against ${resting.orderId}. Remaining resting quantity: ${resting.remainingQty}.`,
            {
              orderId: resting.orderId,
              price: trade.price,
              qty: tradeQty,
            }
          )
        );
      }
    }

    this.matchTimeMs += performance.now() - matchStart;

    if (tradedAny) {
      incoming.status =
        incoming.remainingQty === 0 ? 'FILLED' : 'PARTIAL';

      if (incoming.remainingQty > 0) {
        this.partialFills += 1;
      }
    }

    if (incoming.remainingQty > 0) {
      const insertStart = performance.now();

      this.insertCount += 1;
      this.insertRestingOrder(incoming, steps);

      const activeOrders = this.orderMap.size;

      if (activeOrders > this.maxActiveOrders) {
        this.maxActiveOrders = activeOrders;
      }

      this.insertTimeMs += performance.now() - insertStart;
    }

    return {
      order: incoming,
      trades: executed,
      filledQty: incoming.quantity - incoming.remainingQty,
      remainingQty: incoming.remainingQty,
      operationsPerformed:
        this.operationsPerformed - initialOperations,
      ordersScanned: this.ordersScanned - initialScanned,
      rotations: this.rotations - initialRotations,
      steps,
    };
  }

  public cancelOrder(orderId: string): CancelResult {
    const start = performance.now();

    const initialOperations = this.operationsPerformed;
    const initialScanned = this.ordersScanned;
    const initialRotations = this.rotations;

    this.cancelAttemptCount += 1;
    this.hashLookups += 1;
    this.operationsPerformed += 1;

    const entry = this.orderMap.get(orderId);
    const steps: AlgorithmStep[] = [];

    if (!entry) {
      this.cancelTimeMs += performance.now() - start;

      return {
        cancelled: false,
        order: null,
        operationsPerformed:
          this.operationsPerformed - initialOperations,
        ordersScanned: this.ordersScanned - initialScanned,
        rotations: this.rotations - initialRotations,
        steps,
      };
    }

    const { order, queue, node } = entry;
    const tree = this.getTree(order.side);

    queue.removeNode(node);
    this.operationsPerformed += 1;

    order.status = 'CANCELLED';

    this.orderMap.delete(orderId);
    this.cancellations += 1;
    this.operationsPerformed += 1;

    steps.push(
      ...this.recordStep(
        'ORDER_CANCELLED',
        order.side,
        'Order Cancelled',
        `Order ${orderId} was removed from the FIFO queue.`,
        {
          orderId,
          price: order.price,
        }
      )
    );

    steps.push(
      ...this.recordStep(
        'HASH_DELETE',
        order.side,
        'Hash Map Entry Removed',
        `Removed order ${orderId} from the Hash Map.`,
        { orderId }
      )
    );

    if (queue.isEmpty()) {
      tree.delete(
        order.price,
        this,
        (event) =>
          this.handleRotation(event, order.side, steps)
      );

      steps.push(
        ...this.recordStep(
          'DELETE_NODE',
          order.side,
          'Empty Price Level Deleted',
          `Removed empty AVL Tree node at price ${order.price}.`,
          { price: order.price }
        )
      );
    }

    this.cancelTimeMs += performance.now() - start;

    return {
      cancelled: true,
      order,
      operationsPerformed:
        this.operationsPerformed - initialOperations,
      ordersScanned: this.ordersScanned - initialScanned,
      rotations: this.rotations - initialRotations,
      steps,
    };
  }

  public getHashMapView(
    limit = this.maxHashMapSnapshot
  ): HashMapEntryView[] {
    const result: HashMapEntryView[] = [];

    for (const [orderId, entry] of this.orderMap) {
      if (result.length >= limit) break;

      result.push({
        orderId,
        side: entry.order.side,
        price: entry.order.price,
        remainingQty: entry.order.remainingQty,
        sequence: entry.order.sequence,
        queuePosition: entry.queue.getPosition(orderId),
      });
    }

    return result;
  }

  public getCompactBookState() {
    return {
      bids: this.bids.toCompactDescending(),
      asks: this.asks.toCompactAscending(),
    };
  }

  public getTradeCount(): number {
    return this.tradeSeq;
  }

  public getActiveOrderCount(): number {
    return this.orderMap.size;
  }

  public hasOrder(orderId: string): boolean {
    return this.orderMap.has(orderId);
  }

  public getSummary(
    totalTimeMs: number,
    eventCount: number
  ): EngineRunSummary {
    return {
      implementation: 'OPTIMIZED',
      totalTimeMs,
      avgLatencyUs:
        eventCount > 0 ? (totalTimeMs * 1000) / eventCount : 0,

      insertTimeMs: this.insertTimeMs,
      matchTimeMs: this.matchTimeMs,
      cancelTimeMs: this.cancelTimeMs,

      operationsPerformed: this.operationsPerformed,
      ordersScanned: this.ordersScanned,
      comparisons: this.comparisons,
      rotations: this.rotations,
      hashLookups: this.hashLookups,

      executedTrades: this.tradeSeq,
      partialFills: this.partialFills,
      cancellations: this.cancellations,

      finalBestBid: this.getBestBid(),
      finalBestAsk: this.getBestAsk(),

      remainingOrders: this.orderMap.size,

      trades: this.trackHistory ? this.trades : [],

      finalBookState: this.getCompactBookState(),
    };
  }
}
