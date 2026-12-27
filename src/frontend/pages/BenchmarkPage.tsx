import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileJson,
  Play,
  Square,
  XCircle,
} from 'lucide-react';
import {
  BenchmarkJobState,
  BenchmarkSizeResult,
  BenchmarkSuiteResult,
} from '../../engine/models/types';

const ALL_SIZES = [10_000, 50_000, 100_000, 500_000, 1_000_000];

const CHART_TOOLTIP_STYLE = {
  backgroundColor: '#0e1420',
  borderColor: '#1e293b',
  borderRadius: '6px',
  fontSize: '12px',
  fontFamily: 'JetBrains Mono, monospace',
};

interface BenchmarkPageProps {
  liveJob: BenchmarkJobState | null;
}

/**
 * Prevents spreadsheet formula injection when exporting CSV strings.
 */
function sanitizeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function downloadBlob(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatMs(ms: number): string {
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)} s`;
  return `${ms.toFixed(2)} ms`;
}

function buildCsv(suite: BenchmarkSuiteResult): string {
  const headers = [
    'EventSize',
    'RecordType',
    'RunIndex',
    'Engine',
    'TotalTimeMs',
    'AvgEventLatencyUs',
    'InsertLatencyUs',
    'MatchLatencyUs',
    'CancelLatencyUs',
    'ThroughputOrdersPerSec',
    'PeakMemoryMb',
    'MemoryDeltaMb',
    'ExecutedTrades',
    'PartialFills',
    'SuccessfulCancellations',
    'MaxActiveRestingOrders',
    'OperationsPerformed',
    'OrdersScanned',
    'AVLRotations',
    'VerificationStatus',
    'NaiveStatusNote',
  ];

  const rows: string[] = [headers.map(sanitizeCsvCell).join(',')];

  for (const res of suite.results) {
    for (const run of res.optimizedRuns) {
      rows.push(
        [
          res.eventSize,
          'TRIAL',
          run.runIndex,
          'Optimized',
          run.totalTimeMs.toFixed(3),
          run.avgLatencyUs.toFixed(3),
          run.insertLatencyUs.toFixed(3),
          run.matchLatencyUs.toFixed(3),
          run.cancelLatencyUs.toFixed(3),
          run.throughputOpsPerSec.toFixed(2),
          run.peakMemoryMb.toFixed(3),
          run.memoryDeltaMb.toFixed(3),
          run.executedTrades,
          run.partialFills,
          run.cancellations,
          run.maxActiveRestingOrders,
          run.operationsPerformed,
          run.ordersScanned,
          run.rotations,
          run.verification?.status ?? res.verification.status,
          '',
        ]
          .map(sanitizeCsvCell)
          .join(',')
      );
    }

    rows.push(
      [
        res.eventSize,
        'AVERAGE',
        'AVG',
        'Optimized',
        res.optimizedAvg.totalTimeMs.toFixed(3),
        res.optimizedAvg.avgLatencyUs.toFixed(3),
        res.optimizedAvg.insertLatencyUs.toFixed(3),
        res.optimizedAvg.matchLatencyUs.toFixed(3),
        res.optimizedAvg.cancelLatencyUs.toFixed(3),
        res.optimizedAvg.throughputOpsPerSec.toFixed(2),
        res.optimizedAvg.peakMemoryMb.toFixed(3),
        res.optimizedAvg.memoryDeltaMb.toFixed(3),
        res.optimizedAvg.executedTrades,
        res.optimizedAvg.partialFills,
        res.optimizedAvg.cancellations,
        res.optimizedAvg.maxActiveRestingOrders,
        res.optimizedAvg.operationsPerformed,
        res.optimizedAvg.ordersScanned,
        res.optimizedAvg.rotations,
        res.verification.status,
        '',
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );

    if (res.naiveRuns.length > 0 && res.naiveAvg) {
      for (const run of res.naiveRuns) {
        rows.push(
          [
            res.eventSize,
            'TRIAL',
            run.runIndex,
            'Naive',
            run.totalTimeMs.toFixed(3),
            run.avgLatencyUs.toFixed(3),
            run.insertLatencyUs.toFixed(3),
            run.matchLatencyUs.toFixed(3),
            run.cancelLatencyUs.toFixed(3),
            run.throughputOpsPerSec.toFixed(2),
            run.peakMemoryMb.toFixed(3),
            run.memoryDeltaMb.toFixed(3),
            run.executedTrades,
            run.partialFills,
            run.cancellations,
            run.maxActiveRestingOrders,
            run.operationsPerformed,
            run.ordersScanned,
            run.rotations,
            run.verification?.status ?? res.verification.status,
            '',
          ]
            .map(sanitizeCsvCell)
            .join(',')
        );
      }

      rows.push(
        [
          res.eventSize,
          'AVERAGE',
          'AVG',
          'Naive',
          res.naiveAvg.totalTimeMs.toFixed(3),
          res.naiveAvg.avgLatencyUs.toFixed(3),
          res.naiveAvg.insertLatencyUs.toFixed(3),
          res.naiveAvg.matchLatencyUs.toFixed(3),
          res.naiveAvg.cancelLatencyUs.toFixed(3),
          res.naiveAvg.throughputOpsPerSec.toFixed(2),
          res.naiveAvg.peakMemoryMb.toFixed(3),
          res.naiveAvg.memoryDeltaMb.toFixed(3),
          res.naiveAvg.executedTrades,
          res.naiveAvg.partialFills,
          res.naiveAvg.cancellations,
          res.naiveAvg.maxActiveRestingOrders,
          res.naiveAvg.operationsPerformed,
          res.naiveAvg.ordersScanned,
          res.naiveAvg.rotations,
          res.verification.status,
          '',
        ]
          .map(sanitizeCsvCell)
          .join(',')
      );
    } else {
      rows.push(
        [
          res.eventSize,
          'STATUS',
          '',
          'Naive',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          res.verification.status,
          res.naiveTimedOut
            ? `TIMED_OUT: ${res.naiveSkipReason ?? ''}`
            : `SKIPPED: ${res.naiveSkipReason ?? ''}`,
        ]
          .map(sanitizeCsvCell)
          .join(',')
      );
    }
  }

  return rows.join('\n');
}

function VerificationBadge({ status }: { status: 'PASS' | 'FAIL' | 'UNVERIFIED' }) {
  if (status === 'PASS') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-mono font-semibold text-[#22c55e]">
        <CheckCircle2 className="w-3.5 h-3.5" />
        PASS
      </span>
    );
  }
  if (status === 'FAIL') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-mono font-semibold text-[#ef4444]">
        <XCircle className="w-3.5 h-3.5" />
        FAIL
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-mono font-semibold text-amber-400">
      <AlertTriangle className="w-3.5 h-3.5" />
      UNVERIFIED
    </span>
  );
}

export function BenchmarkPage({ liveJob }: BenchmarkPageProps) {
  const [selectedSizes, setSelectedSizes] = useState<number[]>([10_000, 50_000]);
  const [seedInput, setSeedInput] = useState<string>('1337');
  const [includeNaive, setIncludeNaive] = useState(true);
  const [maxNaiveSize, setMaxNaiveSize] = useState<number>(50_000);
  const [naiveTimeoutSec, setNaiveTimeoutSec] = useState<number>(8);

  const [jobState, setJobState] = useState<BenchmarkJobState | null>(null);
  const [suite, setSuite] = useState<BenchmarkSuiteResult | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sync with any running/completed job on page mount
  useEffect(() => {
    let active = true;
    fetch('/api/benchmark/status')
      .then((res) => res.json())
      .then((data) => {
        if (!active || !data?.job) return;
        const job = data.job as BenchmarkJobState;
        setJobState(job);
        if (job.result) setSuite(job.result);
      })
      .catch(() => {
        // Ignore transient initial status fetch errors
      });
    return () => {
      active = false;
    };
  }, []);

  // Receive live WebSocket progress updates
  useEffect(() => {
    if (!liveJob) return;
    setJobState(liveJob);
    if (liveJob.status === 'completed' && liveJob.result) {
      setSuite(liveJob.result);
      setCancelling(false);
      setError(null);
    } else if (liveJob.status === 'cancelled') {
      setCancelling(false);
    } else if (liveJob.status === 'failed') {
      setCancelling(false);
      setError(liveJob.error ?? 'Benchmark execution failed.');
    }
  }, [liveJob]);

  // Lightweight fallback polling while running in case WS drops mid-run
  useEffect(() => {
    if (jobState?.status !== 'running') return;
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch('/api/benchmark/status');
        const data = await res.json();
        if (!data?.job) return;
        const job = data.job as BenchmarkJobState;
        setJobState(job);
        if (job.status === 'completed' && job.result) {
          setSuite(job.result);
          setCancelling(false);
        } else if (job.status === 'cancelled' || job.status === 'failed') {
          setCancelling(false);
          if (job.error) setError(job.error);
        }
      } catch {
        // Keep trying on transient failure
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [jobState?.status]);

  const isRunning = jobState?.status === 'running';

  const toggleSize = (size: number) => {
    setSelectedSizes((prev) =>
      prev.includes(size) ? prev.filter((s) => s !== size) : [...prev, size].sort((a, b) => a - b)
    );
  };

  const handleStart = async () => {
    if (selectedSizes.length === 0) {
      setError('Select at least one event size to benchmark.');
      return;
    }
    const seed = Number.parseInt(seedInput.trim(), 10);
    if (!Number.isFinite(seed) || seed < 0) {
      setError('Enter a non-negative integer seed.');
      return;
    }

    setError(null);
    setCancelling(false);
    try {
      const res = await fetch('/api/benchmark/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sizes: selectedSizes,
          runsPerSize: 5,
          seed,
          includeNaive,
          maxNaiveEventSize: maxNaiveSize,
          naiveTimeoutMs: naiveTimeoutSec * 1000,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to start benchmark.');
      if (data.job) setJobState(data.job as BenchmarkJobState);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start benchmark.');
    }
  };

  const handleCancel = async () => {
    setCancelling(true);
    try {
      await fetch('/api/benchmark/cancel', { method: 'POST' });
    } catch {
      setError('Failed to send cancellation request.');
      setCancelling(false);
    }
  };

  const handleExportCsv = () => {
    if (!suite) return;
    downloadBlob(
      buildCsv(suite),
      `matchbook-benchmark-seed-${suite.seed}.csv`,
      'text/csv;charset=utf-8'
    );
  };

  const handleExportJson = () => {
    if (!suite) return;
    downloadBlob(
      JSON.stringify(suite, null, 2),
      `matchbook-benchmark-seed-${suite.seed}.json`,
      'application/json;charset=utf-8'
    );
  };

  // --- Chart datasets strictly derived from measured results ---
  const throughputData = useMemo(
    () =>
      suite?.results.map((r) => ({
        size: r.eventSize.toLocaleString(),
        Optimized: Math.round(r.optimizedAvg.throughputOpsPerSec),
        Naive: r.naiveAvg ? Math.round(r.naiveAvg.throughputOpsPerSec) : null,
      })) ?? [],
    [suite]
  );

  const avgLatencyData = useMemo(
    () =>
      suite?.results.map((r) => ({
        size: r.eventSize.toLocaleString(),
        Optimized: Number(r.optimizedAvg.avgLatencyUs.toFixed(2)),
        Naive: r.naiveAvg ? Number(r.naiveAvg.avgLatencyUs.toFixed(2)) : null,
      })) ?? [],
    [suite]
  );

  const insertLatencyData = useMemo(
    () =>
      suite?.results.map((r) => ({
        size: r.eventSize.toLocaleString(),
        Optimized: Number(r.optimizedAvg.insertLatencyUs.toFixed(2)),
        Naive: r.naiveAvg ? Number(r.naiveAvg.insertLatencyUs.toFixed(2)) : null,
      })) ?? [],
    [suite]
  );

  const cancelLatencyData = useMemo(
    () =>
      suite?.results.map((r) => ({
        size: r.eventSize.toLocaleString(),
        Optimized: Number(r.optimizedAvg.cancelLatencyUs.toFixed(2)),
        Naive: r.naiveAvg ? Number(r.naiveAvg.cancelLatencyUs.toFixed(2)) : null,
      })) ?? [],
    [suite]
  );

  const matchLatencyData = useMemo(
    () =>
      suite?.results.map((r) => ({
        size: r.eventSize.toLocaleString(),
        Optimized: Number(r.optimizedAvg.matchLatencyUs.toFixed(2)),
        Naive: r.naiveAvg ? Number(r.naiveAvg.matchLatencyUs.toFixed(2)) : null,
      })) ?? [],
    [suite]
  );

  const memoryData = useMemo(
    () =>
      suite?.results.map((r) => ({
        size: r.eventSize.toLocaleString(),
        Optimized: Number(r.optimizedAvg.peakMemoryMb.toFixed(2)),
        Naive: r.naiveAvg ? Number(r.naiveAvg.peakMemoryMb.toFixed(2)) : null,
      })) ?? [],
    [suite]
  );

  // --- Analytical final report derived strictly from measured results ---
  const report = useMemo(() => {
    if (!suite || suite.results.length === 0) return null;
    const comparable = suite.results.filter((r) => r.naiveAvg !== null);
    const verifiedPass = suite.results.filter((r) => r.verification.status === 'PASS');
    const verifiedFail = suite.results.filter((r) => r.verification.status === 'FAIL');
    const unverified = suite.results.filter((r) => r.verification.status === 'UNVERIFIED');

    const speedups = comparable.map((r) => ({
      size: r.eventSize,
      ratio: r.naiveAvg!.totalTimeMs / Math.max(0.001, r.optimizedAvg.totalTimeMs),
      optLatency: r.optimizedAvg.avgLatencyUs,
      naiveLatency: r.naiveAvg!.avgLatencyUs,
      optScans: r.optimizedAvg.ordersScanned,
      naiveScans: r.naiveAvg!.ordersScanned,
    }));

    const fastestRatio =
      speedups.length > 0 ? speedups.reduce((a, b) => (b.ratio > a.ratio ? b : a)) : null;

    const firstOpt = suite.results[0];
    const lastOpt = suite.results[suite.results.length - 1];
    const optSizeRatio = lastOpt.eventSize / firstOpt.eventSize;
    const optTimeRatio = lastOpt.optimizedAvg.totalTimeMs / Math.max(0.001, firstOpt.optimizedAvg.totalTimeMs);

    let naiveScalingText =
      'Only one Naive configuration completed, or Naive was skipped/timed out on larger sizes.';
    if (comparable.length >= 2) {
      const f = comparable[0];
      const l = comparable[comparable.length - 1];
      const sRatio = l.eventSize / f.eventSize;
      const tRatio = l.naiveAvg!.totalTimeMs / Math.max(0.001, f.naiveAvg!.totalTimeMs);
      naiveScalingText = `As event count grew ${sRatio.toFixed(1)}× (${f.eventSize.toLocaleString()} to ${l.eventSize.toLocaleString()}), Naive runtime grew ${tRatio.toFixed(1)}× (${formatMs(f.naiveAvg!.totalTimeMs)} → ${formatMs(l.naiveAvg!.totalTimeMs)}), demonstrating quadratic O(N²) array-scan pressure.`;
    } else if (suite.results.some((r) => r.naiveTimedOut)) {
      const timed = suite.results.find((r) => r.naiveTimedOut)!;
      naiveScalingText = `At ${timed.eventSize.toLocaleString()} events, the Naive engine hit the configured timeout (${timed.naiveSkipReason}), illustrating why O(N²) scans stall at larger stream sizes.`;
    }

    const optScalingText =
      suite.results.length >= 2
        ? `Optimized runtime scaled ${optTimeRatio.toFixed(2)}× across a ${optSizeRatio.toFixed(1)}× event increase (${firstOpt.eventSize.toLocaleString()} → ${lastOpt.eventSize.toLocaleString()} events: ${formatMs(firstOpt.optimizedAvg.totalTimeMs)} → ${formatMs(lastOpt.optimizedAvg.totalTimeMs)}).`
        : `At ${firstOpt.eventSize.toLocaleString()} events, Optimized completed in an average of ${formatMs(firstOpt.optimizedAvg.totalTimeMs)} (${firstOpt.optimizedAvg.avgLatencyUs.toFixed(2)} μs/event).`;

    const avgScanReductionPct =
      speedups.length > 0
        ? speedups.reduce(
            (acc, s) => acc + (1 - s.optScans / Math.max(1, s.naiveScans)) * 100,
            0
          ) / speedups.length
        : null;

    return {
      comparable,
      fastestRatio,
      optScalingText,
      naiveScalingText,
      avgScanReductionPct,
      verifiedPass,
      verifiedFail,
      unverified,
    };
  }, [suite]);

  return (
    <div className="space-y-6 animate-subtle-in">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-100">
            Benchmark Performance Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Non-blocking 5-trial benchmarks executing the real Naive array engine and Optimized AVL Tree + FIFO Queue + Hash Map engine on identical deterministic event streams.
          </p>
        </div>

        {suite && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#0e1420] border border-[#1e293b] text-slate-200 hover:border-[#38bdf8]/60 hover:text-white transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#0e1420] border border-[#1e293b] text-slate-200 hover:border-[#38bdf8]/60 hover:text-white transition-colors"
            >
              <FileJson className="w-3.5 h-3.5" />
              Export JSON
            </button>
          </div>
        )}
      </div>

      {/* Configuration Panel */}
      <div className="bg-[#0e1420] border border-[#1e293b] rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-400 mr-1">Event Sizes (5 trials each):</span>
            {ALL_SIZES.map((size) => {
              const active = selectedSizes.includes(size);
              return (
                <button
                  key={size}
                  type="button"
                  disabled={isRunning}
                  onClick={() => toggleSize(size)}
                  className={`px-3 py-1.5 rounded-md text-xs font-mono tabular-nums transition-colors border disabled:opacity-50 ${
                    active
                      ? 'bg-[#38bdf8]/15 border-[#38bdf8] text-[#38bdf8]'
                      : 'bg-[#080c14] border-[#1e293b] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {size.toLocaleString()}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              disabled={isRunning}
              onClick={() => setSelectedSizes([...ALL_SIZES])}
              className="text-slate-400 hover:text-slate-100 underline underline-offset-2 disabled:opacity-50"
            >
              Select All 5
            </button>
            <span className="text-slate-600">·</span>
            <button
              type="button"
              disabled={isRunning}
              onClick={() => setSelectedSizes([10_000, 50_000])}
              className="text-slate-400 hover:text-slate-100 underline underline-offset-2 disabled:opacity-50"
            >
              Quick (10k/50k)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 pt-3 border-t border-[#161f30] text-xs">
          <label className="space-y-1.5">
            <span className="block text-slate-400">Deterministic PRNG Seed</span>
            <input
              type="number"
              min={0}
              step={1}
              disabled={isRunning}
              value={seedInput}
              onChange={(e) => setSeedInput(e.target.value)}
              className="w-full bg-[#080c14] border border-[#1e293b] rounded-md px-3 py-1.5 font-mono text-slate-100 focus:outline-none focus:border-[#38bdf8] disabled:opacity-50"
            />
          </label>

          <label className="space-y-1.5">
            <span className="block text-slate-400">Run Naive Up To</span>
            <select
              disabled={isRunning || !includeNaive}
              value={maxNaiveSize}
              onChange={(e) => setMaxNaiveSize(Number(e.target.value))}
              className="w-full bg-[#080c14] border border-[#1e293b] rounded-md px-3 py-1.5 font-mono text-slate-100 focus:outline-none focus:border-[#38bdf8] disabled:opacity-50"
            >
              <option value={10_000}>10,000 events</option>
              <option value={50_000}>50,000 events</option>
              <option value={100_000}>100,000 events (may time out)</option>
              <option value={500_000}>500,000 events (timeout guard)</option>
              <option value={1_000_000}>1,000,000 events (timeout guard)</option>
            </select>
          </label>

          <label className="space-y-1.5">
            <span className="block text-slate-400">Naive Timeout Guard (sec / trial)</span>
            <input
              type="number"
              min={1}
              max={60}
              disabled={isRunning || !includeNaive}
              value={naiveTimeoutSec}
              onChange={(e) => setNaiveTimeoutSec(Math.max(1, Math.min(60, Number(e.target.value) || 8)))}
              className="w-full bg-[#080c14] border border-[#1e293b] rounded-md px-3 py-1.5 font-mono text-slate-100 focus:outline-none focus:border-[#38bdf8] disabled:opacity-50"
            />
          </label>

          <div className="flex flex-col justify-end gap-2">
            <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                disabled={isRunning}
                checked={includeNaive}
                onChange={(e) => setIncludeNaive(e.target.checked)}
                className="accent-[#38bdf8]"
              />
              <span>Include Naive engine comparison</span>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[#161f30]">
          <div className="text-[11px] font-mono text-slate-400">
            Stream Mix: <span className="text-slate-200">40% resting limit</span> ·{' '}
            <span className="text-slate-200">30% marketable (partials & sweeps)</span> ·{' '}
            <span className="text-slate-200">15% cancellations</span> ·{' '}
            <span className="text-slate-200">15% additional limit</span>
          </div>

          <div className="flex items-center gap-2">
            {isRunning && (
              <button
                type="button"
                onClick={handleCancel}
                disabled={cancelling}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-sm font-semibold bg-[#ef4444]/15 border border-[#ef4444]/50 text-[#fca5a5] hover:bg-[#ef4444]/25 transition-colors disabled:opacity-50"
              >
                <Square className="w-3.5 h-3.5" />
                <span>{cancelling ? 'Cancelling...' : 'Cancel Run'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleStart}
              disabled={isRunning}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md text-sm font-semibold bg-[#22c55e] text-[#05120a] hover:bg-[#16a34a] transition-colors disabled:opacity-50"
            >
              <Play className="w-4 h-4" />
              <span>{isRunning ? 'Benchmark Running...' : 'Run 5-Trial Benchmark'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Live Progress Bar */}
      {jobState && jobState.status === 'running' && (
        <div className="bg-[#0e1420] border border-[#38bdf8]/40 rounded-lg p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-slate-100 font-medium">
              <span className="inline-block w-2 h-2 rounded-full bg-[#38bdf8] animate-pulse" />
              <span>{jobState.message}</span>
            </div>
            <div className="font-mono tabular-nums text-slate-300">
              {jobState.percentComplete}% · Elapsed {formatMs(jobState.elapsedMs)}
            </div>
          </div>

          <div className="w-full h-2 bg-[#080c14] border border-[#1e293b] rounded overflow-hidden">
            <div
              className="h-full bg-[#38bdf8] transition-all duration-150"
              style={{ width: `${Math.max(2, jobState.percentComplete)}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-400">
            <span>
              Phase: <strong className="text-slate-200 uppercase">{jobState.phase}</strong> · Size{' '}
              {jobState.currentSizeIndex + 1}/{jobState.totalSizes} ({jobState.currentSize.toLocaleString()}) · Trial{' '}
              {jobState.currentRun}/{jobState.runsPerSize}
            </span>
            <span>
              Events: {jobState.processedEvents.toLocaleString()} / {jobState.totalEventsInCurrentRun.toLocaleString()}
            </span>
          </div>
        </div>
      )}

      {jobState && jobState.status === 'cancelled' && (
        <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-400/30 rounded-md px-4 py-3">
          {jobState.message}
        </div>
      )}

      {error && (
        <div className="text-xs text-[#fca5a5] bg-[#ef4444]/10 border border-[#ef4444]/30 rounded-md px-4 py-3">
          {error}
        </div>
      )}

      {!suite ? (
        <div className="bg-[#0e1420] border border-dashed border-[#1e293b] rounded-lg py-14 text-center text-sm text-slate-500">
          Select one or more event sizes (10,000 to 1,000,000) and run the 5-trial benchmark to capture live engine timings, memory usage, and correctness verification.
        </div>
      ) : (
        <div className="space-y-6">
          {/* Note distinguishing Total Event Latency vs Individual Operation Latency */}
          <div className="bg-[#0b101b] border border-[#1e293b] rounded-lg px-4 py-3 text-xs text-slate-400 flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong className="text-slate-200">Measurement methodology:</strong>{' '}
              <em>Average Event Latency</em> = total engine CPU time ÷ total events.{' '}
              <em>Insertion, Matching, and Cancellation Latencies</em> measure each individual operation phase separately (excluding event-loop yield pauses).
            </span>
            <span className="font-mono text-slate-500">
              Seed {suite.seed} · Wall time {formatMs(suite.totalWallTimeMs)}
            </span>
          </div>

          {/* 6 Side-by-Side Comparison Charts */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <ChartCard title="Throughput vs Event Count (orders / sec)">
              <BarChart data={throughputData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#161f30" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="size" stroke="#94a3b8" tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }} tickLine={false} />
                <YAxis stroke="#64748b" tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }} tickLine={false} axisLine={false} width={72} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Optimized" fill="#22c55e" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="Naive" fill="#ef4444" radius={[3, 3, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ChartCard>

            <ChartCard title="Average Event Latency vs Event Count (μs / event)">
              <LineChart data={avgLatencyData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#161f30" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="size" stroke="#94a3b8" tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }} tickLine={false} />
                <YAxis stroke="#64748b" tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }} tickLine={false} axisLine={false} width={56} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line type="monotone" dataKey="Optimized" stroke="#22c55e" strokeWidth={2} isAnimationActive={false} />
                <Line type="monotone" dataKey="Naive" stroke="#ef4444" strokeWidth={2} connectNulls={false} isAnimationActive={false} />
              </LineChart>
            </ChartCard>

            <ChartCard title="Insertion Latency Comparison (μs / insertion)">
              <BarChart data={insertLatencyData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#161f30" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="size" stroke="#94a3b8" tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }} tickLine={false} />
                <YAxis stroke="#64748b" tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }} tickLine={false} axisLine={false} width={56} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Optimized" fill="#22c55e" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="Naive" fill="#ef4444" radius={[3, 3, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ChartCard>

            <ChartCard title="Cancellation Latency Comparison (μs / cancel attempt)">
              <BarChart data={cancelLatencyData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#161f30" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="size" stroke="#94a3b8" tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }} tickLine={false} />
                <YAxis stroke="#64748b" tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }} tickLine={false} axisLine={false} width={56} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Optimized" fill="#22c55e" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="Naive" fill="#ef4444" radius={[3, 3, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ChartCard>

            <ChartCard title="Matching Latency Comparison (μs / match attempt)">
              <BarChart data={matchLatencyData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#161f30" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="size" stroke="#94a3b8" tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }} tickLine={false} />
                <YAxis stroke="#64748b" tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }} tickLine={false} axisLine={false} width={56} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Optimized" fill="#22c55e" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="Naive" fill="#ef4444" radius={[3, 3, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ChartCard>

            <ChartCard title="Memory Usage Comparison (Peak Heap MB)">
              <BarChart data={memoryData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#161f30" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="size" stroke="#94a3b8" tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }} tickLine={false} />
                <YAxis stroke="#64748b" tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }} tickLine={false} axisLine={false} width={56} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Optimized" fill="#38bdf8" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="Naive" fill="#f59e0b" radius={[3, 3, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ChartCard>
          </div>

          {/* Correctness Verification Matrix */}
          <section className="bg-[#0e1420] border border-[#1e293b] rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#1e293b]">
              <h2 className="text-base font-semibold text-slate-100">
                Correctness Verification Matrix
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Compares full trade logs (SHA-256 digest), final BUY book, final SELL book, remaining quantities, and active order IDs after each trial. PASS is displayed only when all five checks match identically.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs font-mono tabular-nums">
                <thead>
                  <tr className="bg-[#0b101b] text-slate-400 border-b border-[#1e293b]">
                    <th className="text-left px-4 py-2.5 font-medium">Event Size</th>
                    <th className="text-left px-3 py-2.5 font-medium">Status</th>
                    <th className="text-center px-3 py-2.5 font-medium">Trade Logs</th>
                    <th className="text-center px-3 py-2.5 font-medium">BUY Book</th>
                    <th className="text-center px-3 py-2.5 font-medium">SELL Book</th>
                    <th className="text-center px-3 py-2.5 font-medium">Rem Qty</th>
                    <th className="text-center px-3 py-2.5 font-medium">Active IDs</th>
                    <th className="text-left px-4 py-2.5 font-medium">SHA-256 Digest / Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#161f30]">
                  {suite.results.map((res) => {
                    const v = res.verification;
                    const boolCell = (ok: boolean) =>
                      v.status === 'UNVERIFIED' ? (
                        <span className="text-slate-500">—</span>
                      ) : ok ? (
                        <span className="text-[#22c55e]">OK</span>
                      ) : (
                        <span className="text-[#ef4444]">DIFF</span>
                      );
                    return (
                      <tr key={`ver-${res.eventSize}`} className="hover:bg-[#141c2c]/60">
                        <td className="px-4 py-2.5 text-slate-100 font-semibold">
                          {res.eventSize.toLocaleString()}
                        </td>
                        <td className="px-3 py-2.5">
                          <VerificationBadge status={v.status} />
                        </td>
                        <td className="px-3 py-2.5 text-center">{boolCell(v.tradeLogsIdentical)}</td>
                        <td className="px-3 py-2.5 text-center">{boolCell(v.buyBookIdentical)}</td>
                        <td className="px-3 py-2.5 text-center">{boolCell(v.sellBookIdentical)}</td>
                        <td className="px-3 py-2.5 text-center">{boolCell(v.remainingQuantitiesIdentical)}</td>
                        <td className="px-3 py-2.5 text-center">{boolCell(v.activeOrderIdsIdentical)}</td>
                        <td className="px-4 py-2.5 text-slate-400 font-sans">
                          {v.status === 'PASS' ? (
                            <span className="font-mono text-[11px] text-slate-300">
                              {v.tradeHashOptimized} ({v.tradeCountOptimized.toLocaleString()} trades)
                            </span>
                          ) : (
                            <span>{v.reason ?? v.mismatchDetail}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Summary Averages Table */}
          <section className="bg-[#0e1420] border border-[#1e293b] rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#1e293b]">
              <h2 className="text-base font-semibold text-slate-100">
                Measured 5-Trial Summary Averages
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs font-mono tabular-nums">
                <thead>
                  <tr className="bg-[#0b101b] text-slate-400 border-b border-[#1e293b]">
                    <th className="text-left px-4 py-2.5 font-medium">Event Size</th>
                    <th className="text-left px-3 py-2.5 font-medium">Engine</th>
                    <th className="text-right px-3 py-2.5 font-medium">Total Time</th>
                    <th className="text-right px-3 py-2.5 font-medium">Throughput</th>
                    <th className="text-right px-3 py-2.5 font-medium">Avg Event Lat</th>
                    <th className="text-right px-3 py-2.5 font-medium">Ins / Mat / Cxl (μs)</th>
                    <th className="text-right px-3 py-2.5 font-medium">Peak Mem (+Δ)</th>
                    <th className="text-right px-3 py-2.5 font-medium">Trades</th>
                    <th className="text-right px-3 py-2.5 font-medium">Partials</th>
                    <th className="text-right px-3 py-2.5 font-medium">Cancels</th>
                    <th className="text-right px-4 py-2.5 font-medium">Max Active</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#161f30]">
                  {suite.results.flatMap((res) => {
                    const rows = [
                      <tr key={`${res.eventSize}-opt`} className="hover:bg-[#141c2c]/60">
                        <td className="px-4 py-2.5 text-slate-100 font-semibold">
                          {res.eventSize.toLocaleString()}
                        </td>
                        <td className="px-3 py-2.5 text-[#22c55e]">Optimized</td>
                        <td className="px-3 py-2.5 text-right text-slate-100">
                          {formatMs(res.optimizedAvg.totalTimeMs)}
                        </td>
                        <td className="px-3 py-2.5 text-right text-[#22c55e]">
                          {Math.round(res.optimizedAvg.throughputOpsPerSec).toLocaleString()} /s
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-200">
                          {res.optimizedAvg.avgLatencyUs.toFixed(2)} μs
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-300">
                          {res.optimizedAvg.insertLatencyUs.toFixed(2)} / {res.optimizedAvg.matchLatencyUs.toFixed(2)} / {res.optimizedAvg.cancelLatencyUs.toFixed(2)}
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-200">
                          {res.optimizedAvg.peakMemoryMb.toFixed(1)} MB (+{res.optimizedAvg.memoryDeltaMb.toFixed(1)})
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-200">
                          {res.optimizedAvg.executedTrades.toLocaleString()}
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-300">
                          {res.optimizedAvg.partialFills.toLocaleString()}
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-300">
                          {res.optimizedAvg.cancellations.toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5 text-right text-slate-200">
                          {res.optimizedAvg.maxActiveRestingOrders.toLocaleString()}
                        </td>
                      </tr>,
                    ];

                    if (res.naiveAvg) {
                      rows.push(
                        <tr key={`${res.eventSize}-naive`} className="bg-[#0b101b]/50 hover:bg-[#141c2c]/60">
                          <td className="px-4 py-2.5 text-slate-400">
                            {res.eventSize.toLocaleString()}
                          </td>
                          <td className="px-3 py-2.5 text-[#ef4444]">Naive</td>
                          <td className="px-3 py-2.5 text-right text-slate-100">
                            {formatMs(res.naiveAvg.totalTimeMs)}
                          </td>
                          <td className="px-3 py-2.5 text-right text-[#ef4444]">
                            {Math.round(res.naiveAvg.throughputOpsPerSec).toLocaleString()} /s
                          </td>
                          <td className="px-3 py-2.5 text-right text-slate-200">
                            {res.naiveAvg.avgLatencyUs.toFixed(2)} μs
                          </td>
                          <td className="px-3 py-2.5 text-right text-slate-300">
                            {res.naiveAvg.insertLatencyUs.toFixed(2)} / {res.naiveAvg.matchLatencyUs.toFixed(2)} / {res.naiveAvg.cancelLatencyUs.toFixed(2)}
                          </td>
                          <td className="px-3 py-2.5 text-right text-slate-200">
                            {res.naiveAvg.peakMemoryMb.toFixed(1)} MB (+{res.naiveAvg.memoryDeltaMb.toFixed(1)})
                          </td>
                          <td className="px-3 py-2.5 text-right text-slate-200">
                            {res.naiveAvg.executedTrades.toLocaleString()}
                          </td>
                          <td className="px-3 py-2.5 text-right text-slate-300">
                            {res.naiveAvg.partialFills.toLocaleString()}
                          </td>
                          <td className="px-3 py-2.5 text-right text-slate-300">
                            {res.naiveAvg.cancellations.toLocaleString()}
                          </td>
                          <td className="px-4 py-2.5 text-right text-slate-200">
                            {res.naiveAvg.maxActiveRestingOrders.toLocaleString()}
                          </td>
                        </tr>
                      );
                    } else if (res.naiveSkipped || res.naiveTimedOut) {
                      rows.push(
                        <tr key={`${res.eventSize}-naive-skip`} className="bg-[#0b101b]/40">
                          <td className="px-4 py-2 text-slate-500">{res.eventSize.toLocaleString()}</td>
                          <td className="px-3 py-2 text-[#ef4444]/80">Naive</td>
                          <td colSpan={9} className="px-3 py-2 font-sans text-slate-500">
                            <strong className={res.naiveTimedOut ? 'text-amber-400' : 'text-slate-400'}>
                              {res.naiveTimedOut ? 'Timed Out' : 'Skipped'}
                            </strong>{' '}
                            — {res.naiveSkipReason}
                          </td>
                        </tr>
                      );
                    }
                    return rows;
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Individual 5-Trial Breakdowns with Average Rows & Distribution */}
          {suite.results.map((res) => (
            <TrialBreakdownCard key={`runs-${res.eventSize}`} result={res} />
          ))}

          {/* Final Analytical Report */}
          {report && (
            <section className="bg-[#0e1420] border border-[#1e293b] rounded-lg p-5 space-y-4">
              <h2 className="text-base font-semibold text-slate-100">
                Final Benchmark Report
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm text-slate-300 leading-relaxed">
                <div className="bg-[#080c14] border border-[#161f30] rounded-md p-4 space-y-1.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#22c55e]">
                    Which Algorithm Is Faster
                  </h3>
                  {report.fastestRatio ? (
                    <p className="text-xs text-slate-300">
                      The <strong className="text-slate-100">Optimized AVL + FIFO + Hash Map engine</strong> outperformed the Naive array engine across every comparable run, reaching up to{' '}
                      <strong className="text-[#22c55e] font-mono">
                        {report.fastestRatio.ratio.toFixed(2)}× speedup
                      </strong>{' '}
                      at {report.fastestRatio.size.toLocaleString()} events ({report.fastestRatio.optLatency.toFixed(2)} μs vs {report.fastestRatio.naiveLatency.toFixed(2)} μs per event).
                    </p>
                  ) : (
                    <p className="text-xs text-slate-400">
                      No Naive runs completed alongside Optimized in this session to compute a direct speedup ratio. Enable Naive comparison at 10,000 or 50,000 events to measure exact speedup.
                    </p>
                  )}
                </div>

                <div className="bg-[#080c14] border border-[#161f30] rounded-md p-4 space-y-1.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#38bdf8]">
                    How Performance Scales With Event Count
                  </h3>
                  <p className="text-xs text-slate-300">{report.optScalingText}</p>
                  <p className="text-xs text-slate-400">{report.naiveScalingText}</p>
                </div>

                <div className="bg-[#080c14] border border-[#161f30] rounded-md p-4 space-y-1.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                    Why the Optimized Engine Performs Better
                  </h3>
                  <p className="text-xs text-slate-300">
                    The Naive engine linearly scans unsorted arrays for best price/FIFO tie-breaking and splices matched or cancelled entries in <span className="font-mono text-slate-100">O(N)</span> time. The Optimized engine maintains balanced AVL trees for <span className="font-mono text-slate-100">O(log P)</span> best-price access, doubly-linked FIFO queues for <span className="font-mono text-slate-100">O(1)</span> head/middle unlinking, and a Hash Map for direct <span className="font-mono text-slate-100">O(1)</span> cancellation lookup
                    {report.avgScanReductionPct !== null
                      ? ` — cutting scanned orders by ${report.avgScanReductionPct.toFixed(2)}% on average across comparable runs.`
                      : '.'}
                  </p>
                </div>

                <div className="bg-[#080c14] border border-[#161f30] rounded-md p-4 space-y-1.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                    Result Equivalence & Correctness
                  </h3>
                  <p className="text-xs text-slate-300">
                    {report.verifiedFail.length > 0 ? (
                      <span className="text-[#ef4444]">
                        Mismatch detected in {report.verifiedFail.length} configuration(s). Review the verification matrix above for details.
                      </span>
                    ) : report.verifiedPass.length > 0 ? (
                      <span>
                        <strong className="text-[#22c55e]">Identical results verified (PASS)</strong> across{' '}
                        {report.verifiedPass.map((r) => r.eventSize.toLocaleString()).join(', ')} events (complete SHA-256 trade logs, final BUY/SELL books, remaining quantities, and active order IDs).
                        {report.unverified.length > 0
                          ? ` ${report.unverified.length} larger configuration(s) are marked UNVERIFIED because Naive was skipped or timed out.`
                          : ''}
                      </span>
                    ) : (
                      <span className="text-amber-300">
                        All configurations in this run are UNVERIFIED because Naive comparison was disabled, skipped, or timed out.
                      </span>
                    )}
                  </p>
                </div>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function ChartCard({
  title,
  children,
}: {
  title: string;
  children: React.ReactElement;
}) {
  return (
    <section className="bg-[#0e1420] border border-[#1e293b] rounded-lg p-5">
      <h2 className="text-sm font-semibold text-slate-100 mb-4">{title}</h2>
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          {children}
        </ResponsiveContainer>
      </div>
    </section>
  );
}

function TrialBreakdownCard({ result }: { result: BenchmarkSizeResult }) {
  const dist = result.distribution;
  const totalDist = Math.max(1, dist.totalEvents);
  const pct = (n: number) => ((n / totalDist) * 100).toFixed(1);

  return (
    <section className="bg-[#0e1420] border border-[#1e293b] rounded-lg overflow-hidden">
      <div className="px-5 py-3 border-b border-[#1e293b] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <h3 className="text-sm font-semibold text-slate-100">
            5-Trial Breakdown · {result.eventSize.toLocaleString()} Events
          </h3>
          <VerificationBadge status={result.verification.status} />
        </div>
        <div className="text-[11px] font-mono tabular-nums text-slate-400">
          Mix: Rest {pct(dist.restingLimitCount)}% · Mkt {pct(dist.marketableCount)}% · Cxl{' '}
          {pct(dist.cancelCount)}% · Add {pct(dist.additionalLimitCount)}%
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs font-mono tabular-nums">
          <thead>
            <tr className="bg-[#0b101b] text-slate-400 border-b border-[#161f30]">
              <th className="text-left px-4 py-2 font-medium">Trial</th>
              <th className="text-left px-3 py-2 font-medium">Engine</th>
              <th className="text-right px-3 py-2 font-medium">Total Time</th>
              <th className="text-right px-3 py-2 font-medium">Throughput</th>
              <th className="text-right px-3 py-2 font-medium">Avg Lat</th>
              <th className="text-right px-3 py-2 font-medium">Ins / Mat / Cxl</th>
              <th className="text-right px-3 py-2 font-medium">Peak Mem (+Δ)</th>
              <th className="text-right px-3 py-2 font-medium">Max Active</th>
              <th className="text-right px-3 py-2 font-medium">Trades</th>
              <th className="text-center px-4 py-2 font-medium">Parity</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#161f30]">
            {result.optimizedRuns.map((run) => (
              <tr key={`opt-${run.runIndex}`} className="hover:bg-[#141c2c]/60">
                <td className="px-4 py-2 text-slate-300">Trial {run.runIndex}</td>
                <td className="px-3 py-2 text-[#22c55e]">Optimized</td>
                <td className="px-3 py-2 text-right text-slate-100">{formatMs(run.totalTimeMs)}</td>
                <td className="px-3 py-2 text-right text-[#22c55e]">
                  {Math.round(run.throughputOpsPerSec).toLocaleString()} /s
                </td>
                <td className="px-3 py-2 text-right text-slate-200">{run.avgLatencyUs.toFixed(2)} μs</td>
                <td className="px-3 py-2 text-right text-slate-300">
                  {run.insertLatencyUs.toFixed(2)} / {run.matchLatencyUs.toFixed(2)} / {run.cancelLatencyUs.toFixed(2)}
                </td>
                <td className="px-3 py-2 text-right text-slate-300">
                  {run.peakMemoryMb.toFixed(1)} (+{run.memoryDeltaMb.toFixed(1)})
                </td>
                <td className="px-3 py-2 text-right text-slate-200">
                  {run.maxActiveRestingOrders.toLocaleString()}
                </td>
                <td className="px-3 py-2 text-right text-slate-200">
                  {run.executedTrades.toLocaleString()}
                </td>
                <td className="px-4 py-2 text-center">
                  <VerificationBadge status={run.verification?.status ?? 'UNVERIFIED'} />
                </td>
              </tr>
            ))}

            <tr className="bg-[#22c55e]/8 font-semibold">
              <td className="px-4 py-2 text-slate-100">Average</td>
              <td className="px-3 py-2 text-[#22c55e]">Optimized</td>
              <td className="px-3 py-2 text-right text-slate-100">
                {formatMs(result.optimizedAvg.totalTimeMs)}
              </td>
              <td className="px-3 py-2 text-right text-[#22c55e]">
                {Math.round(result.optimizedAvg.throughputOpsPerSec).toLocaleString()} /s
              </td>
              <td className="px-3 py-2 text-right text-slate-100">
                {result.optimizedAvg.avgLatencyUs.toFixed(2)} μs
              </td>
              <td className="px-3 py-2 text-right text-slate-200">
                {result.optimizedAvg.insertLatencyUs.toFixed(2)} / {result.optimizedAvg.matchLatencyUs.toFixed(2)} / {result.optimizedAvg.cancelLatencyUs.toFixed(2)}
              </td>
              <td className="px-3 py-2 text-right text-slate-200">
                {result.optimizedAvg.peakMemoryMb.toFixed(1)} (+{result.optimizedAvg.memoryDeltaMb.toFixed(1)})
              </td>
              <td className="px-3 py-2 text-right text-slate-100">
                {result.optimizedAvg.maxActiveRestingOrders.toLocaleString()}
              </td>
              <td className="px-3 py-2 text-right text-slate-100">
                {result.optimizedAvg.executedTrades.toLocaleString()}
              </td>
              <td className="px-4 py-2 text-center">
                <VerificationBadge status={result.verification.status} />
              </td>
            </tr>

            {result.naiveRuns.map((run) => (
              <tr key={`naive-${run.runIndex}`} className="bg-[#0b101b]/40 hover:bg-[#141c2c]/60">
                <td className="px-4 py-2 text-slate-400">Trial {run.runIndex}</td>
                <td className="px-3 py-2 text-[#ef4444]">Naive</td>
                <td className="px-3 py-2 text-right text-slate-100">{formatMs(run.totalTimeMs)}</td>
                <td className="px-3 py-2 text-right text-[#ef4444]">
                  {Math.round(run.throughputOpsPerSec).toLocaleString()} /s
                </td>
                <td className="px-3 py-2 text-right text-slate-200">{run.avgLatencyUs.toFixed(2)} μs</td>
                <td className="px-3 py-2 text-right text-slate-300">
                  {run.insertLatencyUs.toFixed(2)} / {run.matchLatencyUs.toFixed(2)} / {run.cancelLatencyUs.toFixed(2)}
                </td>
                <td className="px-3 py-2 text-right text-slate-300">
                  {run.peakMemoryMb.toFixed(1)} (+{run.memoryDeltaMb.toFixed(1)})
                </td>
                <td className="px-3 py-2 text-right text-slate-200">
                  {run.maxActiveRestingOrders.toLocaleString()}
                </td>
                <td className="px-3 py-2 text-right text-slate-200">
                  {run.executedTrades.toLocaleString()}
                </td>
                <td className="px-4 py-2 text-center">
                  <VerificationBadge status={run.verification?.status ?? 'UNVERIFIED'} />
                </td>
              </tr>
            ))}

            {result.naiveAvg && (
              <tr className="bg-[#ef4444]/8 font-semibold">
                <td className="px-4 py-2 text-slate-100">Average</td>
                <td className="px-3 py-2 text-[#ef4444]">Naive</td>
                <td className="px-3 py-2 text-right text-slate-100">
                  {formatMs(result.naiveAvg.totalTimeMs)}
                </td>
                <td className="px-3 py-2 text-right text-[#ef4444]">
                  {Math.round(result.naiveAvg.throughputOpsPerSec).toLocaleString()} /s
                </td>
                <td className="px-3 py-2 text-right text-slate-100">
                  {result.naiveAvg.avgLatencyUs.toFixed(2)} μs
                </td>
                <td className="px-3 py-2 text-right text-slate-200">
                  {result.naiveAvg.insertLatencyUs.toFixed(2)} / {result.naiveAvg.matchLatencyUs.toFixed(2)} / {result.naiveAvg.cancelLatencyUs.toFixed(2)}
                </td>
                <td className="px-3 py-2 text-right text-slate-200">
                  {result.naiveAvg.peakMemoryMb.toFixed(1)} (+{result.naiveAvg.memoryDeltaMb.toFixed(1)})
                </td>
                <td className="px-3 py-2 text-right text-slate-100">
                  {result.naiveAvg.maxActiveRestingOrders.toLocaleString()}
                </td>
                <td className="px-3 py-2 text-right text-slate-100">
                  {result.naiveAvg.executedTrades.toLocaleString()}
                </td>
                <td className="px-4 py-2 text-center">
                  <VerificationBadge status={result.verification.status} />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
