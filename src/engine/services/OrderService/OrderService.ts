
import { MatchingEngine } from '../MatchingEngine/MatchingEngine';
import {
  CancelResult,
  ComparisonResult,
  EngineEvent,
  ExecutionResult,
  OrderBookSnapshot,
  OrderRequest,
} from '../../models/types';
import { generateEventStream } from '../../benchmark/eventGenerator';

export class OrderService {
  public readonly engine = new MatchingEngine();

  public getSnapshot(): OrderBookSnapshot {
    return this.engine.getSnapshot();
  }

  public getVisualizerSnapshot() {
    return this.engine.getVisualizerSnapshot();
  }

  public placeOrder(req: OrderRequest): {
    result: ExecutionResult;
    snapshot: OrderBookSnapshot;
  } {
    const result = this.engine.submitOrder(req);
    return { result, snapshot: this.engine.getSnapshot() };
  }

  public cancelOrder(orderId: string): {
    result: CancelResult;
    snapshot: OrderBookSnapshot;
  } {
    const result = this.engine.cancelOrder(orderId);
    return { result, snapshot: this.engine.getSnapshot() };
  }

  public reset(): OrderBookSnapshot {
    this.engine.reset();
    return this.engine.getSnapshot();
  }

  public loadSampleBook(): OrderBookSnapshot {
    this.engine.reset();

    const seedOrders: OrderRequest[] = [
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
      { orderId: 'B-1008', side: 'BUY', price: 1002, quantity: 60 },
      { orderId: 'S-2007', side: 'SELL', price: 1000, quantity: 30 },
    ];

    for (const order of seedOrders) {
      this.engine.submitOrder(order);
    }

    return this.engine.getSnapshot();
  }

  public runVisualizerScenario(
    scenario: 'LL' | 'RR' | 'LR' | 'RL' | 'FIFO_SWEEP' | 'CANCEL_REMOVE'
  ) {
    this.engine.reset();

    let sequence: Array<
      { kind: 'PLACE'; req: OrderRequest } |
      { kind: 'CANCEL'; orderId: string }
    > = [];

    switch (scenario) {
      case 'LL':
        sequence = [
          { kind: 'PLACE', req: { orderId: 'V-30', side: 'BUY', price: 1030, quantity: 25 } },
          { kind: 'PLACE', req: { orderId: 'V-20', side: 'BUY', price: 1020, quantity: 40 } },
          { kind: 'PLACE', req: { orderId: 'V-10', side: 'BUY', price: 1010, quantity: 60 } },
        ];
        break;

      case 'RR':
        sequence = [
          { kind: 'PLACE', req: { orderId: 'V-10', side: 'SELL', price: 1010, quantity: 30 } },
          { kind: 'PLACE', req: { orderId: 'V-20', side: 'SELL', price: 1020, quantity: 45 } },
          { kind: 'PLACE', req: { orderId: 'V-30', side: 'SELL', price: 1030, quantity: 50 } },
        ];
        break;

      case 'LR':
        sequence = [
          { kind: 'PLACE', req: { orderId: 'V-30', side: 'BUY', price: 1030, quantity: 25 } },
          { kind: 'PLACE', req: { orderId: 'V-10', side: 'BUY', price: 1010, quantity: 35 } },
          { kind: 'PLACE', req: { orderId: 'V-20', side: 'BUY', price: 1020, quantity: 50 } },
        ];
        break;

      case 'RL':
        sequence = [
          { kind: 'PLACE', req: { orderId: 'V-10', side: 'SELL', price: 1010, quantity: 30 } },
          { kind: 'PLACE', req: { orderId: 'V-30', side: 'SELL', price: 1030, quantity: 40 } },
          { kind: 'PLACE', req: { orderId: 'V-20', side: 'SELL', price: 1020, quantity: 55 } },
        ];
        break;

      case 'FIFO_SWEEP':
        sequence = [
          { kind: 'PLACE', req: { orderId: 'S-1', side: 'SELL', price: 1005, quantity: 30 } },
          { kind: 'PLACE', req: { orderId: 'S-2', side: 'SELL', price: 1005, quantity: 40 } },
          { kind: 'PLACE', req: { orderId: 'S-3', side: 'SELL', price: 1008, quantity: 50 } },
          { kind: 'PLACE', req: { orderId: 'B-1', side: 'BUY', price: 1008, quantity: 85 } },
        ];
        break;

      case 'CANCEL_REMOVE':
        sequence = [
          { kind: 'PLACE', req: { orderId: 'B-1', side: 'BUY', price: 1000, quantity: 50 } },
          { kind: 'PLACE', req: { orderId: 'B-2', side: 'BUY', price: 1000, quantity: 30 } },
          { kind: 'PLACE', req: { orderId: 'B-3', side: 'BUY', price: 995, quantity: 40 } },
          { kind: 'PLACE', req: { orderId: 'B-4', side: 'BUY', price: 1005, quantity: 20 } },
          { kind: 'CANCEL', orderId: 'B-1' },
          { kind: 'CANCEL', orderId: 'B-4' },
        ];
        break;
    }

    for (const item of sequence) {
      if (item.kind === 'PLACE') {
        this.engine.submitOrder(item.req);
      } else {
        this.engine.cancelOrder(item.orderId);
      }
    }

    return this.engine.getSnapshot();
  }

  // Compare one BUY order and one SELL order using both algorithms.
  public compareSingleOrder(
    buyOrder: OrderRequest,
    sellOrder: OrderRequest
  ) {
    return MatchingEngine.compareSingleOrder(buyOrder, sellOrder);
  }

  // Existing bulk comparison.
  public compare(
    eventCount: number,
    seed: number,
    customEvents?: EngineEvent[]
  ): ComparisonResult {
    const safeCount = Math.max(10, Math.min(25_000, Math.floor(eventCount)));
    const safeSeed = Number.isFinite(seed) ? Math.floor(seed) : 42;

    const events =
      customEvents && customEvents.length > 0
        ? customEvents
        : generateEventStream(safeCount, safeSeed);

    return MatchingEngine.compareImplementations(events, safeSeed);
  }
}
