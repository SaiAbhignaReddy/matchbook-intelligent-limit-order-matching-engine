import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, SkipForward } from 'lucide-react';
import { OrderBookSnapshot, SerializedAVLNode, Side } from '../../engine/models/types';
import { AVLTreeDiagram } from '../components/AVLTreeDiagram';

interface VisualizerPageProps {
  snapshot: OrderBookSnapshot;
  onRunScenario: (
    scenario: 'LL' | 'RR' | 'LR' | 'RL' | 'FIFO_SWEEP' | 'CANCEL_REMOVE'
  ) => Promise<OrderBookSnapshot>;
}

const SCENARIOS: Array<{
  id: 'LL' | 'RR' | 'LR' | 'RL' | 'FIFO_SWEEP' | 'CANCEL_REMOVE';
  label: string;
  note: string;
}> = [
  { id: 'LL', label: 'LL Rotation', note: 'Insert 1030, 1020, 1010 (BUY)' },
  { id: 'RR', label: 'RR Rotation', note: 'Insert 1010, 1020, 1030 (SELL)' },
  { id: 'LR', label: 'LR Rotation', note: 'Insert 1030, 1010, 1020 (BUY)' },
  { id: 'RL', label: 'RL Rotation', note: 'Insert 1010, 1030, 1020 (SELL)' },
  { id: 'FIFO_SWEEP', label: 'FIFO Sweep', note: 'Multi-level match across resting queue' },
  { id: 'CANCEL_REMOVE', label: 'Cancel & Remove', note: 'O(1) queue unlink + empty node delete' },
];

export function VisualizerPage({ snapshot, onRunScenario }: VisualizerPageProps) {
  const stepsWithSnap = useMemo(
    () => snapshot.recentSteps.filter((s) => s.snapshotAfter !== undefined),
    [snapshot.recentSteps]
  );

  const [stepIdx, setStepIdx] = useState<number>(-1); // -1 means follow latest
  const [playing, setPlaying] = useState(false);
  const [selectedNode, setSelectedNode] = useState<{ side: Side; node: SerializedAVLNode } | null>(null);
  const [runningScenario, setRunningScenario] = useState<string | null>(null);

  const effectiveIdx = stepIdx === -1 ? stepsWithSnap.length - 1 : Math.min(stepIdx, stepsWithSnap.length - 1);
  const activeStep = effectiveIdx >= 0 ? stepsWithSnap[effectiveIdx] : null;

  useEffect(() => {
    if (!playing) return;
    if (stepsWithSnap.length === 0) {
      setPlaying(false);
      return;
    }
    const timer = window.setInterval(() => {
      setStepIdx((curr) => {
        const curIdx = curr === -1 ? 0 : curr;
        if (curIdx >= stepsWithSnap.length - 1) {
          setPlaying(false);
          return stepsWithSnap.length - 1;
        }
        return curIdx + 1;
      });
    }, 900);
    return () => window.clearInterval(timer);
  }, [playing, stepsWithSnap.length]);

  const bidTree = activeStep?.snapshotAfter?.bidTree ?? snapshot.bidTree;
  const askTree = activeStep?.snapshotAfter?.askTree ?? snapshot.askTree;
  const hashMap = activeStep?.snapshotAfter?.hashMap ?? snapshot.hashMap;
  const bestBid = activeStep?.snapshotAfter?.bestBid ?? snapshot.bestBid;
  const bestAsk = activeStep?.snapshotAfter?.bestAsk ?? snapshot.bestAsk;

  const highlighted = activeStep?.rotationNodes
    ? activeStep.rotationNodes
    : activeStep?.price !== undefined
      ? [activeStep.price]
      : [];

  const handleScenario = async (id: 'LL' | 'RR' | 'LR' | 'RL' | 'FIFO_SWEEP' | 'CANCEL_REMOVE') => {
    setRunningScenario(id);
    setPlaying(false);
    setSelectedNode(null);
    try {
      await onRunScenario(id);
      setStepIdx(0);
      setPlaying(true);
    } finally {
      setRunningScenario(null);
    }
  };

  return (
    <div className="space-y-6 animate-subtle-in">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-100">
            Algorithm Visualizer
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Inspect live self-balancing AVL Trees, click any price node to view its doubly-linked FIFO queue, and step through rotations and matches.
          </p>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-400">
          Step <strong className="text-slate-100">{effectiveIdx >= 0 ? effectiveIdx + 1 : 0}</strong> / {stepsWithSnap.length}
        </div>
      </div>

      {/* Scenario toolbar */}
      <div className="bg-[#0e1420] border border-[#1e293b] rounded-lg p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-400 mr-1">Demo Scenarios:</span>
          {SCENARIOS.map((sc) => (
            <button
              key={sc.id}
              type="button"
              onClick={() => handleScenario(sc.id)}
              disabled={runningScenario !== null}
              title={sc.note}
              className="px-3 py-1.5 rounded-md text-xs font-medium bg-[#141c2c] border border-[#1e293b] text-slate-200 hover:border-[#38bdf8] hover:text-white transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              {sc.label}
            </button>
          ))}
        </div>

        {/* Playback bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[#161f30]">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                setStepIdx(Math.max(0, effectiveIdx - 1));
              }}
              disabled={effectiveIdx <= 0}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#141c2c] border border-[#1e293b] text-xs text-slate-200 hover:border-[#334155] disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (effectiveIdx >= stepsWithSnap.length - 1) {
                  setStepIdx(0);
                }
                setPlaying((p) => !p);
              }}
              disabled={stepsWithSnap.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#38bdf8] text-[#05131f] text-xs font-semibold hover:bg-sky-300 disabled:opacity-40"
            >
              {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{playing ? 'Pause' : 'Play'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                setStepIdx(Math.min(stepsWithSnap.length - 1, effectiveIdx + 1));
              }}
              disabled={effectiveIdx >= stepsWithSnap.length - 1}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#141c2c] border border-[#1e293b] text-xs text-slate-200 hover:border-[#334155] disabled:opacity-40"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                setStepIdx(-1);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#141c2c] border border-[#1e293b] text-xs text-slate-300 hover:text-white"
            >
              <SkipForward className="w-3.5 h-3.5" />
              <span>Latest</span>
            </button>
          </div>

          {activeStep ? (
            <div className="min-w-0 flex-1 text-right sm:text-left sm:pl-4">
              <div className="text-xs font-semibold text-[#38bdf8] truncate">
                {activeStep.title}
              </div>
              <div className="text-xs text-slate-400 truncate">{activeStep.detail}</div>
            </div>
          ) : (
            <div className="text-xs text-slate-500">Select a scenario or place an order to record execution steps.</div>
          )}
        </div>
      </div>

      {/* AVL Trees */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <section className="bg-[#0e1420] border border-[#1e293b] rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#22c55e]">BUY AVL Tree (Bids)</h2>
            <span className="text-xs font-mono text-slate-400">
              Best Bid (max): {bestBid ?? '—'}
            </span>
          </div>
          <AVLTreeDiagram
            root={bidTree}
            side="BUY"
            bestPrice={bestBid}
            highlightedPrices={activeStep?.side === 'BUY' ? highlighted : []}
            selectedPrice={selectedNode?.side === 'BUY' ? selectedNode.node.price : null}
            onSelectNode={(node) => setSelectedNode({ side: 'BUY', node })}
          />
        </section>

        <section className="bg-[#0e1420] border border-[#1e293b] rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#ef4444]">SELL AVL Tree (Asks)</h2>
            <span className="text-xs font-mono text-slate-400">
              Best Ask (min): {bestAsk ?? '—'}
            </span>
          </div>
          <AVLTreeDiagram
            root={askTree}
            side="SELL"
            bestPrice={bestAsk}
            highlightedPrices={activeStep?.side === 'SELL' ? highlighted : []}
            selectedPrice={selectedNode?.side === 'SELL' ? selectedNode.node.price : null}
            onSelectNode={(node) => setSelectedNode({ side: 'SELL', node })}
          />
        </section>
      </div>

      {/* Selected Node FIFO Queue Inspector & Hash Map */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-5 bg-[#0e1420] border border-[#1e293b] rounded-lg p-5 space-y-3">
          <h2 className="text-base font-semibold text-slate-100">
            FIFO Queue Inspector (Doubly Linked List)
          </h2>
          {!selectedNode ? (
            <p className="text-sm text-slate-500 py-6 text-center border border-dashed border-[#1e293b] rounded-md">
              Click any price node in either AVL Tree above to inspect its linked-list queue nodes.
            </p>
          ) : (
            <div className="space-y-3">
              <div className="text-xs font-mono tabular-nums text-slate-400">
                <span className={selectedNode.side === 'BUY' ? 'text-[#22c55e]' : 'text-[#ef4444]'}>
                  {selectedNode.side}
                </span>{' '}
                Price Node <strong className="text-slate-100">{selectedNode.node.price}</strong> · Height{' '}
                {selectedNode.node.height} · Balance {selectedNode.node.balanceFactor} · Total Qty{' '}
                {selectedNode.node.totalQty}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedNode.node.orders.map((ord, idx) => (
                  <div key={ord.orderId} className="flex items-center gap-2">
                    <div className="px-3 py-2 rounded bg-[#080c14] border border-[#1e293b] font-mono text-xs tabular-nums">
                      <div className="text-slate-100 font-semibold">{ord.orderId}</div>
                      <div className="text-slate-400">
                        qty {ord.remainingQty} · #{idx + 1}
                      </div>
                    </div>
                    {idx < selectedNode.node.orders.length - 1 && (
                      <span className="text-slate-500 font-mono text-xs">⇄</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="xl:col-span-7 bg-[#0e1420] border border-[#1e293b] rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-[#1e293b] flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Hash Map Order-ID Index</h2>
              <p className="text-xs text-slate-400">Maps orderId → (side, price, queue node reference) for O(1) cancellations</p>
            </div>
            <span className="text-xs font-mono text-slate-500">{hashMap.length} indexed</span>
          </div>
          <div className="max-h-60 overflow-y-auto overflow-x-auto">
            <table className="w-full text-xs font-mono tabular-nums">
              <thead>
                <tr className="bg-[#0b101b] text-slate-400 border-b border-[#161f30]">
                  <th className="text-left px-4 py-2 font-medium">Order ID Key</th>
                  <th className="text-left px-3 py-2 font-medium">Side</th>
                  <th className="text-right px-3 py-2 font-medium">Tree Node Price</th>
                  <th className="text-right px-3 py-2 font-medium">Queue Index</th>
                  <th className="text-right px-4 py-2 font-medium">Remaining</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#161f30]">
                {hashMap.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center font-sans text-slate-500">
                      Hash Map is empty.
                    </td>
                  </tr>
                ) : (
                  hashMap.map((entry) => (
                    <tr key={entry.orderId} className="hover:bg-[#141c2c]/60">
                      <td className="px-4 py-2 text-[#38bdf8]">{entry.orderId}</td>
                      <td className={`px-3 py-2 ${entry.side === 'BUY' ? 'text-[#22c55e]' : 'text-[#ef4444]'}`}>
                        {entry.side}
                      </td>
                      <td className="px-3 py-2 text-right text-slate-100">{entry.price}</td>
                      <td className="px-3 py-2 text-right text-slate-400">node[{entry.queuePosition}]</td>
                      <td className="px-4 py-2 text-right text-slate-200">{entry.remainingQty}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
