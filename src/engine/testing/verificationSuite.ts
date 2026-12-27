
import {
  OrderRequest,
  Side,
} from '../models/types';

import { AVLTree } from '../data-structures/AVLTree/AVLTree';
import { FIFOQueue } from '../data-structures/FIFOQueue/FIFOQueue';
import { NaiveOrderBook } from '../algorithms/naive/NaiveOrderBook';
import { OptimizedOrderBook } from '../algorithms/optimized/OptimizedOrderBook';

export interface VerificationTestResult {
  category: string;
  name: string;
  passed: boolean;
  durationMs: number;
  detail: string;
  error: string | null;
}

export interface VerificationSuiteReport {
  results: VerificationTestResult[];
  passed: number;
  failed: number;
  total: number;
  totalDurationMs: number;
}

type TestFunction = () => void;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function assertEqual<T>(
  actual: T,
  expected: T,
  message: string
): void {
  if (actual !== expected) {
    throw new Error(
      `${message}. Expected ${String(expected)}, received ${String(actual)}`
    );
  }
}

function assertDeepEqual(
  actual: unknown,
  expected: unknown,
  message: string
): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(message);
  }
}

function runParityCheck(
  naive: NaiveOrderBook,
  optimized: OptimizedOrderBook
): void {
  assertDeepEqual(
    naive.getCompactBookState(),
    optimized.getCompactBookState(),
    'Naive and optimized book states do not match'
  );

  assertEqual(
    naive.getTradeCount(),
    optimized.getTradeCount(),
    'Trade counts do not match'
  );

  assertEqual(
    naive.getActiveOrderCount(),
    optimized.getActiveOrderCount(),
    'Active order counts do not match'
  );
}

function runTest(
  category: string,
  name: string,
  test: TestFunction
): VerificationTestResult {
  const start = performance.now();

  try {
    test();

    return {
      category,
      name,
      passed: true,
      durationMs: performance.now() - start,
      detail: 'Test passed successfully.',
      error: null,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : String(error);

    return {
      category,
      name,
      passed: false,
      durationMs: performance.now() - start,
      detail: message,
      error: message,
    };
  }
}

export function runVerificationSuite(): VerificationSuiteReport {
  const suiteStart = performance.now();
  const results: VerificationTestResult[] = [];

  // TEST 1: AVL insertion and balancing.
  results.push(
    runTest('AVL Tree', 'AVL insertion and balancing', () => {
      const tree = new AVLTree();

      const values = [30, 20, 10, 40, 50, 25, 35, 45];

      for (const price of values) {
        tree.getOrInsert(price);
      }

      assertEqual(tree.size, values.length, 'AVL size is incorrect');

      assert(
        tree.verifyInvariants(),
        'AVL invariants failed after insertion'
      );

      assertEqual(tree.getMinNode()?.key, 10, 'Incorrect minimum');
      assertEqual(tree.getMaxNode()?.key, 50, 'Incorrect maximum');
    })
  );

  // TEST 2: AVL deletion.
  results.push(
    runTest('AVL Tree', 'AVL deletion and balance verification', () => {
      const tree = new AVLTree();

      for (let i = 1; i <= 500; i++) {
        tree.getOrInsert(i);
      }

      assertEqual(tree.size, 500, 'Initial AVL size is incorrect');

      for (let i = 1; i <= 500; i += 2) {
        tree.delete(i);
      }

      assertEqual(tree.size, 250, 'AVL deletion count is incorrect');

      assert(
        tree.verifyInvariants(),
        'AVL invariants failed after deletion'
      );

      assertEqual(
        tree.getMinNode()?.key,
        2,
        'Incorrect minimum after deletion'
      );
    })
  );

  // TEST 3: FIFO queue.
  results.push(
    runTest('FIFO Queue', 'FIFO ordering and node removal', () => {
      const queue = new FIFOQueue();

      const first = {
        orderId: 'Q-1',
        side: 'BUY' as Side,
        price: 100,
        quantity: 10,
        remainingQty: 10,
        status: 'ACTIVE' as const,
        sequence: 1,
        timestamp: Date.now(),
      };

      const second = {
        ...first,
        orderId: 'Q-2',
        sequence: 2,
      };

      const third = {
        ...first,
        orderId: 'Q-3',
        sequence: 3,
      };

      const node1 = queue.enqueue(first);

      queue.enqueue(second);
      queue.enqueue(third);

      assertEqual(queue.size, 3, 'Queue size should be 3');

      assertEqual(
        queue.peek()?.order.orderId,
        'Q-1',
        'FIFO order is incorrect'
      );

      queue.removeNode(node1);

      assertEqual(queue.size, 2, 'Queue size after removal is incorrect');

      assertEqual(
        queue.peek()?.order.orderId,
        'Q-2',
        'Queue head after removal is incorrect'
      );
    })
  );

  // TEST 4: Middle, head and tail cancellation.
  results.push(
    runTest(
      'Cancellation',
      'Middle-node, head, and tail cancellation with O(1) cost and empty level removal',
      () => {
        const opt = new OptimizedOrderBook();

        opt.placeOrder({
          orderId: 'B-HEAD',
          side: 'BUY',
          price: 100,
          quantity: 10,
        });

        opt.placeOrder({
          orderId: 'B-MID',
          side: 'BUY',
          price: 100,
          quantity: 20,
        });

        opt.placeOrder({
          orderId: 'B-TAIL',
          side: 'BUY',
          price: 100,
          quantity: 30,
        });

        const cMid = opt.cancelOrder('B-MID');

        assertEqual(cMid.cancelled, true, 'Middle cancellation failed');
        assertEqual(cMid.ordersScanned, 0, 'Middle cancellation scanned orders');

        assertEqual(
          cMid.operationsPerformed,
          3,
          'Middle cancellation should use exactly 3 operations'
        );

        const cHead = opt.cancelOrder('B-HEAD');

        assertEqual(cHead.cancelled, true, 'Head cancellation failed');
        assertEqual(cHead.ordersScanned, 0, 'Head cancellation scanned orders');

        const cTail = opt.cancelOrder('B-TAIL');

        assertEqual(cTail.cancelled, true, 'Tail cancellation failed');
        assertEqual(cTail.ordersScanned, 0, 'Tail cancellation scanned orders');

        assertEqual(
          opt.getActiveOrderCount(),
          0,
          'Active order count should be zero'
        );

        assertEqual(
          opt.getBidLevels().length,
          0,
          'Empty AVL price level was not removed'
        );

        assertEqual(
          opt.cancelOrder('UNKNOWN').cancelled,
          false,
          'Unknown cancellation should fail'
        );
      }
    )
  );

  // TEST 5: HashMap consistency.
  results.push(
    runTest('HashMap', 'HashMap consistency after insertion and cancellation', () => {
      const opt = new OptimizedOrderBook();

      opt.placeOrder({
        orderId: 'H-1',
        side: 'BUY',
        price: 100,
        quantity: 10,
      });

      opt.placeOrder({
        orderId: 'H-2',
        side: 'BUY',
        price: 101,
        quantity: 20,
      });

      assert(opt.hasOrder('H-1'), 'H-1 missing from HashMap');
      assert(opt.hasOrder('H-2'), 'H-2 missing from HashMap');

      opt.cancelOrder('H-1');

      assert(!opt.hasOrder('H-1'), 'Cancelled order remains in HashMap');
      assert(opt.hasOrder('H-2'), 'H-2 was unexpectedly removed');

      assertEqual(
        opt.getHashMapView().length,
        1,
        'HashMap snapshot size is incorrect'
      );
    })
  );

  // TEST 6: Price-time priority.
  results.push(
    runTest('Matching', 'Price-time priority matching', () => {
      const opt = new OptimizedOrderBook();

      opt.placeOrder({
        orderId: 'S-1',
        side: 'SELL',
        price: 105,
        quantity: 10,
      });

      opt.placeOrder({
        orderId: 'S-2',
        side: 'SELL',
        price: 103,
        quantity: 10,
      });

      opt.placeOrder({
        orderId: 'S-3',
        side: 'SELL',
        price: 103,
        quantity: 10,
      });

      const result = opt.placeOrder({
        orderId: 'B-1',
        side: 'BUY',
        price: 110,
        quantity: 15,
      });

      assertEqual(result.trades.length, 2, 'Expected two trades');

      assertEqual(
        result.trades[0].restingOrderId,
        'S-2',
        'Best-price order should execute first'
      );

      assertEqual(
        result.trades[1].restingOrderId,
        'S-3',
        'FIFO priority should execute second'
      );

      assertEqual(
        result.trades[0].price,
        103,
        'Execution should use resting order price'
      );
    })
  );

  // TEST 7: Partial and full fills.
  results.push(
    runTest('Matching', 'Partial and full order fills', () => {
      const opt = new OptimizedOrderBook();

      opt.placeOrder({
        orderId: 'S-10',
        side: 'SELL',
        price: 100,
        quantity: 10,
      });

      const result = opt.placeOrder({
        orderId: 'B-10',
        side: 'BUY',
        price: 100,
        quantity: 15,
      });

      assertEqual(result.filledQty, 10, 'Filled quantity is incorrect');
      assertEqual(result.remainingQty, 5, 'Remaining quantity is incorrect');

      assertEqual(
        result.order.status,
        'PARTIAL',
        'Incoming order should be partially filled'
      );

      assertEqual(
        opt.getActiveOrderCount(),
        1,
        'Remaining incoming order should be active'
      );
    })
  );

  // TEST 8: Naive and optimized parity.
  results.push(
    runTest('Parity', 'Naive and optimized parity over 3000 events', () => {
      const naive = new NaiveOrderBook();
      const optimized = new OptimizedOrderBook();

      const activeIds: string[] = [];

      for (let i = 1; i <= 3000; i++) {
        if (i % 7 === 0 && activeIds.length > 0) {
          const index = i % activeIds.length;
          const orderId = activeIds[index];

          naive.cancelOrder(orderId);
          optimized.cancelOrder(orderId);

          activeIds.splice(index, 1);
        } else {
          const order: OrderRequest = {
            orderId: `P-${i}`,
            side: i % 2 === 0 ? 'BUY' : 'SELL',
            price: 95 + (i % 11),
            quantity: 1 + (i % 20),
          };

          naive.placeOrder(order);
          optimized.placeOrder(order);

          activeIds.push(order.orderId);
        }
      }

      runParityCheck(naive, optimized);
    })
  );

  // TEST 9: Empty book and unknown cancellation.
  results.push(
    runTest('Order Book', 'Empty book and unknown cancellation behavior', () => {
      const naive = new NaiveOrderBook();
      const optimized = new OptimizedOrderBook();

      assertEqual(naive.getBestBid(), null, 'Naive best bid should be null');
      assertEqual(naive.getBestAsk(), null, 'Naive best ask should be null');

      assertEqual(
        optimized.getBestBid(),
        null,
        'Optimized best bid should be null'
      );

      assertEqual(
        optimized.getBestAsk(),
        null,
        'Optimized best ask should be null'
      );

      assertEqual(
        naive.cancelOrder('UNKNOWN'),
        false,
        'Naive unknown cancellation should fail'
      );

      assertEqual(
        optimized.cancelOrder('UNKNOWN').cancelled,
        false,
        'Optimized unknown cancellation should fail'
      );
    })
  );

  // TEST 10: Benchmark smoke test.
  results.push(
    runTest('Benchmark', '10,000 order insertion and matching smoke test', () => {
      const naive = new NaiveOrderBook({ trackHistory: false });
      const optimized = new OptimizedOrderBook({ trackHistory: false });

      for (let i = 1; i <= 10000; i++) {
        const order: OrderRequest = {
          orderId: `BENCH-${i}`,
          side: i % 2 === 0 ? 'BUY' : 'SELL',
          price: i % 2 === 0 ? 90 : 110,
          quantity: 1,
        };

        naive.placeOrder(order);
        optimized.placeOrder(order);
      }

      assertEqual(
        naive.getTradeCount(),
        optimized.getTradeCount(),
        'Benchmark trade counts differ'
      );

      runParityCheck(naive, optimized);
    })
  );

  // TEST 11: Deterministic event mix.
  results.push(
    runTest('Events', 'Deterministic placement and cancellation event mix', () => {
      const naive = new NaiveOrderBook();
      const optimized = new OptimizedOrderBook();

      for (let i = 1; i <= 500; i++) {
        if (i % 5 === 0) {
          const orderId = `EV-${i - 1}`;

          naive.cancelOrder(orderId);
          optimized.cancelOrder(orderId);
        } else {
          const order: OrderRequest = {
            orderId: `EV-${i}`,
            side: i % 2 === 0 ? 'BUY' : 'SELL',
            price: 100 + (i % 5),
            quantity: 1 + (i % 10),
          };

          naive.placeOrder(order);
          optimized.placeOrder(order);
        }
      }

      runParityCheck(naive, optimized);
    })
  );

  const passed = results.filter((result) => result.passed).length;
  const failed = results.length - passed;

  return {
    results,
    passed,
    failed,
    total: results.length,
    totalDurationMs: performance.now() - suiteStart,
  };
}

export async function runAsyncBenchmarkSmokeChecks(): Promise<VerificationSuiteReport> {
  return runVerificationSuite();
}
