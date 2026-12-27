
import { Router, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { OrderService } from '../../engine/services/OrderService/OrderService';
import { DsaLabService } from '../../engine/services/DsaLabService/DsaLabService';
import { EngineValidationError } from '../../engine/services/MatchingEngine/MatchingEngine';
import {
  BENCHMARK_EVENT_SIZES,
  BenchmarkCancelledError,
  BenchmarkOptions,
  runBenchmarkSuiteAsync,
} from '../../engine/benchmark/BenchmarkRunner';
import { runVerificationSuite } from '../../engine/testing/verificationSuite';
import { BenchmarkJobState } from '../../engine/models/types';
import type { WsHub } from '../ws/wsHub';

const ALLOWED_SCENARIOS = new Set([
  'LL',
  'RR',
  'LR',
  'RL',
  'FIFO_SWEEP',
  'CANCEL_REMOVE',
]);

const ALLOWED_BENCHMARK_SIZES = new Set<number>(BENCHMARK_EVENT_SIZES);

function parseBenchmarkOptions(body: Record<string, unknown>): {
  ok: true;
  options: Required<BenchmarkOptions>;
} | { ok: false; error: string } {
  const rawSizes = Array.isArray(body?.sizes) ? body.sizes : [10_000];

  const uniqueSizes = Array.from(
    new Set(
      rawSizes
        .map((n: unknown) => Number(n))
        .filter((n: number) => ALLOWED_BENCHMARK_SIZES.has(n))
    )
  ).sort((a, b) => a - b);

  if (uniqueSizes.length === 0) {
    return {
      ok: false,
      error: `Select at least one supported event size: ${BENCHMARK_EVENT_SIZES.join(', ')}.`,
    };
  }

  const rawRuns = Number(body?.runsPerSize ?? 5);
  const runsPerSize = Number.isFinite(rawRuns)
    ? Math.max(1, Math.min(5, Math.floor(rawRuns)))
    : 5;

  const rawSeed = Number(body?.seed ?? 1337);
  const seed = Number.isFinite(rawSeed)
    ? Math.max(0, Math.min(2_147_483_647, Math.floor(rawSeed)))
    : 1337;

  const includeNaive =
    body?.includeNaive === undefined ? true : Boolean(body.includeNaive);

  const rawMaxNaive = Number(body?.maxNaiveEventSize ?? 50_000);

  const maxNaiveEventSize = ALLOWED_BENCHMARK_SIZES.has(rawMaxNaive)
    ? rawMaxNaive
    : Math.min(
        1_000_000,
        Math.max(
          10_000,
          Number.isFinite(rawMaxNaive) ? Math.floor(rawMaxNaive) : 50_000
        )
      );

  const rawTimeout = Number(body?.naiveTimeoutMs ?? 8_000);

  const naiveTimeoutMs = Number.isFinite(rawTimeout)
    ? Math.min(60_000, Math.max(500, Math.floor(rawTimeout)))
    : 8_000;

  return {
    ok: true,
    options: {
      sizes: uniqueSizes,
      runsPerSize,
      seed,
      includeNaive,
      maxNaiveEventSize,
      naiveTimeoutMs,
    },
  };
}

export function createApiRouter(
  orderService: OrderService,
  wsHub: WsHub
): Router {
  const router = Router();
  const dsaLab = new DsaLabService();

  let currentBenchmarkJob: BenchmarkJobState | null = null;
  let cancelBenchmarkRequested = false;
  let lastProgressBroadcastAt = 0;

  const emitJobState = (state: BenchmarkJobState, force = false) => {
    currentBenchmarkJob = state;

    const now = Date.now();

    if (force || now - lastProgressBroadcastAt >= 80) {
      lastProgressBroadcastAt = now;
      wsHub.broadcastBenchmarkProgress(state);
    }
  };

  router.get('/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      connectedClients: wsHub.getClientCount(),
    });
  });

  router.get('/state', (_req: Request, res: Response) => {
    res.json(orderService.getSnapshot());
  });

  router.get('/visualizer', (_req: Request, res: Response) => {
    res.json(orderService.getVisualizerSnapshot());
  });

  router.post('/orders', (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};

      const orderId =
        typeof body.orderId === 'string' ? body.orderId.trim() : '';

      const side = body.side;
      const price = Number(body.price);
      const quantity = Number(body.quantity);

      const { result, snapshot } = orderService.placeOrder({
        orderId,
        side,
        price,
        quantity,
      });

      wsHub.broadcastSnapshot(snapshot);

      res.status(201).json({ result, snapshot });
    } catch (err) {
      if (err instanceof EngineValidationError) {
        res.status(400).json({ error: err.message });
        return;
      }

      res.status(500).json({ error: 'Failed to process order.' });
    }
  });

  router.delete('/orders/:orderId', (req: Request, res: Response) => {
    try {
      const rawId = req.params.orderId;
      const orderId = Array.isArray(rawId) ? rawId[0] : rawId;

      const { result, snapshot } = orderService.cancelOrder(
        decodeURIComponent(orderId ?? '')
      );

      wsHub.broadcastSnapshot(snapshot);

      res.json({ result, snapshot });
    } catch (err) {
      if (err instanceof EngineValidationError) {
        res.status(400).json({ error: err.message });
        return;
      }

      res.status(500).json({ error: 'Failed to cancel order.' });
    }
  });

  router.post('/engine/reset', (_req: Request, res: Response) => {
    const snapshot = orderService.reset();

    wsHub.broadcastSnapshot(snapshot);

    res.json({ snapshot });
  });

  router.post('/engine/seed', (_req: Request, res: Response) => {
    const snapshot = orderService.loadSampleBook();

    wsHub.broadcastSnapshot(snapshot);

    res.json({ snapshot });
  });

  router.post('/visualizer/scenario', (req: Request, res: Response) => {
    const scenario = String(req.body?.scenario ?? '');

    if (!ALLOWED_SCENARIOS.has(scenario)) {
      res.status(400).json({ error: 'Unsupported visualizer scenario.' });
      return;
    }

    const snapshot = orderService.runVisualizerScenario(
      scenario as
        | 'LL'
        | 'RR'
        | 'LR'
        | 'RL'
        | 'FIFO_SWEEP'
        | 'CANCEL_REMOVE'
    );

    wsHub.broadcastSnapshot(snapshot);

    res.json({ snapshot });
  });

  // Existing bulk comparison endpoint
  router.post('/compare', (req: Request, res: Response) => {
    try {
      const eventCount = Number(req.body?.eventCount ?? 1500);
      const seed = Number(req.body?.seed ?? 42);

      if (
        !Number.isFinite(eventCount) ||
        eventCount < 10 ||
        eventCount > 25_000
      ) {
        res.status(400).json({
          error:
            'Event count must be between 10 and 25,000 for side-by-side comparison.',
        });
        return;
      }

      const comparison = orderService.compare(eventCount, seed);

      res.json(comparison);
    } catch {
      res.status(500).json({ error: 'Failed to run comparison.' });
    }
  });

  // Compare one BUY order and one SELL order.
  router.post('/compare-single', (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};

      const buy = body.buyOrder ?? {};
      const sell = body.sellOrder ?? {};

      const buyOrder = {
        orderId:
          typeof buy.orderId === 'string' ? buy.orderId.trim() : '',
        side: 'BUY' as const,
        price: Number(buy.price),
        quantity: Number(buy.quantity),
      };

      const sellOrder = {
        orderId:
          typeof sell.orderId === 'string' ? sell.orderId.trim() : '',
        side: 'SELL' as const,
        price: Number(sell.price),
        quantity: Number(sell.quantity),
      };

      const comparison = orderService.compareSingleOrder(
        buyOrder,
        sellOrder
      );

      res.json(comparison);
    } catch (err) {
      if (err instanceof EngineValidationError) {
        res.status(400).json({ error: err.message });
        return;
      }

      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Failed to compare BUY and SELL orders.',
      });
    }
  });

  // Non-blocking asynchronous benchmark job endpoints
  router.get('/benchmark/status', (_req: Request, res: Response) => {
    if (!currentBenchmarkJob) {
      res.json({ status: 'idle', job: null });
      return;
    }

    res.json({
      status: currentBenchmarkJob.status,
      job: currentBenchmarkJob,
    });
  });

  router.post('/benchmark/start', (req: Request, res: Response) => {
    if (currentBenchmarkJob?.status === 'running') {
      res.status(409).json({
        error:
          'A benchmark run is already in progress. Cancel it before starting another.',
        job: currentBenchmarkJob,
      });
      return;
    }

    const parsed = parseBenchmarkOptions(req.body ?? {});

    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const opts = parsed.options;
    const jobId = randomUUID();

    cancelBenchmarkRequested = false;

    const initialState: BenchmarkJobState = {
      jobId,
      status: 'running',
      phase: 'generating',
      currentSizeIndex: 0,
      totalSizes: opts.sizes.length,
      currentSize: opts.sizes[0],
      currentRun: 1,
      runsPerSize: opts.runsPerSize,
      processedEvents: 0,
      totalEventsInCurrentRun: opts.sizes[0],
      completedWorkUnits: 0,
      totalWorkUnits: 1,
      percentComplete: 0,
      elapsedMs: 0,
      seed: opts.seed,
      includeNaive: opts.includeNaive,
      maxNaiveEventSize: opts.maxNaiveEventSize,
      naiveTimeoutMs: opts.naiveTimeoutMs,
      message: 'Starting benchmark suite...',
      error: null,
      result: null,
    };

    emitJobState(initialState, true);

    void (async () => {
      try {
        const suite = await runBenchmarkSuiteAsync(opts, {
          shouldCancel: () => cancelBenchmarkRequested,

          onProgress: (p) => {
            emitJobState({
              jobId,
              status: 'running',
              phase: p.phase,
              currentSizeIndex: p.currentSizeIndex,
              totalSizes: p.totalSizes,
              currentSize: p.currentSize,
              currentRun: p.currentRun,
              runsPerSize: p.runsPerSize,
              processedEvents: p.processedEvents,
              totalEventsInCurrentRun: p.totalEventsInCurrentRun,
              completedWorkUnits: p.completedWorkUnits,
              totalWorkUnits: p.totalWorkUnits,
              percentComplete: p.percentComplete,
              elapsedMs: p.elapsedMs,
              seed: opts.seed,
              includeNaive: opts.includeNaive,
              maxNaiveEventSize: opts.maxNaiveEventSize,
              naiveTimeoutMs: opts.naiveTimeoutMs,
              message: p.message,
              error: null,
              result: null,
            });
          },
        });

        emitJobState(
          {
            jobId,
            status: 'completed',
            phase: 'done',
            currentSizeIndex: opts.sizes.length - 1,
            totalSizes: opts.sizes.length,
            currentSize: opts.sizes[opts.sizes.length - 1],
            currentRun: opts.runsPerSize,
            runsPerSize: opts.runsPerSize,
            processedEvents: opts.sizes[opts.sizes.length - 1],
            totalEventsInCurrentRun: opts.sizes[opts.sizes.length - 1],
            completedWorkUnits: 1,
            totalWorkUnits: 1,
            percentComplete: 100,
            elapsedMs: suite.totalWallTimeMs,
            seed: opts.seed,
            includeNaive: opts.includeNaive,
            maxNaiveEventSize: opts.maxNaiveEventSize,
            naiveTimeoutMs: opts.naiveTimeoutMs,
            message: 'Benchmark suite completed.',
            error: null,
            result: suite,
          },
          true
        );
      } catch (err) {
        if (err instanceof BenchmarkCancelledError) {
          emitJobState(
            {
              ...(currentBenchmarkJob ?? initialState),
              jobId,
              status: 'cancelled',
              phase: 'done',
              message: 'Benchmark cancelled by user.',
              error: null,
              result: null,
            },
            true
          );

          return;
        }

        emitJobState(
          {
            ...(currentBenchmarkJob ?? initialState),
            jobId,
            status: 'failed',
            phase: 'done',
            message: 'Benchmark execution failed.',
            error: 'Benchmark execution failed unexpectedly.',
            result: null,
          },
          true
        );
      }
    })();

    res.status(202).json({ jobId, job: initialState });
  });

  router.post('/benchmark/cancel', (_req: Request, res: Response) => {
    if (!currentBenchmarkJob || currentBenchmarkJob.status !== 'running') {
      res.json({
        cancelled: false,
        message: 'No benchmark run is currently active.',
      });

      return;
    }

    cancelBenchmarkRequested = true;

    emitJobState(
      {
        ...currentBenchmarkJob,
        message: 'Cancellation requested — stopping after current slice...',
      },
      true
    );

    res.json({
      cancelled: true,
      jobId: currentBenchmarkJob.jobId,
    });
  });

  // Backward-compatible benchmark endpoint
  router.post('/benchmark', async (req: Request, res: Response) => {
    if (currentBenchmarkJob?.status === 'running') {
      res.status(409).json({
        error:
          'A benchmark run is already in progress. Cancel it before starting another.',
      });

      return;
    }

    const parsed = parseBenchmarkOptions(req.body ?? {});

    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    try {
      const suite = await runBenchmarkSuiteAsync(parsed.options);

      res.json(suite);
    } catch {
      res.status(500).json({ error: 'Benchmark execution failed.' });
    }
  });

  // DSA Concepts Lab routes
  router.get('/dsa-lab/state', (_req: Request, res: Response) => {
    res.json(dsaLab.getSnapshot());
  });

  router.post('/dsa-lab/reset', (_req: Request, res: Response) => {
    res.json(dsaLab.reset());
  });

  router.post('/dsa-lab/seed-sample', (_req: Request, res: Response) => {
    res.json(dsaLab.seedSample());
  });

  router.post('/dsa-lab/order', (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};

      const snapshot = dsaLab.placeOrder({
        orderId:
          typeof body.orderId === 'string' ? body.orderId.trim() : '',
        side: body.side,
        price: Number(body.price),
        quantity: Number(body.quantity),
      });

      res.status(201).json(snapshot);
    } catch (err) {
      if (err instanceof EngineValidationError) {
        res.status(400).json({ error: err.message });
        return;
      }

      res.status(500).json({ error: 'Failed to execute lab order.' });
    }
  });

  router.post('/dsa-lab/cancel', (req: Request, res: Response) => {
    try {
      const orderId =
        typeof req.body?.orderId === 'string'
          ? req.body.orderId.trim()
          : '';

      res.json(dsaLab.cancelOrder(orderId));
    } catch (err) {
      if (err instanceof EngineValidationError) {
        res.status(400).json({ error: err.message });
        return;
      }

      res.status(500).json({ error: 'Failed to cancel lab order.' });
    }
  });

  router.get('/dsa-lab/lookup/:orderId', (req: Request, res: Response) => {
    const rawId = req.params.orderId;

    const orderId = decodeURIComponent(
      Array.isArray(rawId) ? rawId[0] : rawId ?? ''
    ).trim();

    if (!orderId) {
      res.status(400).json({ error: 'Order ID is required.' });
      return;
    }

    const snap = orderService.getSnapshot();

    const entry = snap.hashMap.find((e) => e.orderId === orderId) ?? null;

    res.json({
      found: entry !== null,
      orderId,
      entry,
    });
  });

  router.post('/dsa-lab/run-tests', (_req: Request, res: Response) => {
    try {
      res.json(runVerificationSuite());
    } catch {
      res.status(500).json({
        error: 'Failed to execute automated verification suite.',
      });
    }
  });

  return router;
}
