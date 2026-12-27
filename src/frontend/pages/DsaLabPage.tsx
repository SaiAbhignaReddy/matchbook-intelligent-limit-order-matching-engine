import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  Play,
  RotateCcw,
  Search,
  Trash2,
  Plus,
} from 'lucide-react';
import {
  ExecutionResult,
  HashMapEntryView,
  OrderBookSnapshot,
  OrderRequest,
  Side,
} from '../../engine/models/types';
import type { LabSnapshot } from '../../engine/services/DsaLabService/DsaLabService';
import type { VerificationSuiteReport } from '../../engine/testing/verificationSuite';
import { AVLTreeDiagram } from '../components/AVLTreeDiagram';

interface DsaLabPageProps {
  liveSnapshot: OrderBookSnapshot;
  onPlaceLiveOrder: (req: OrderRequest) => Promise<ExecutionResult>;
  onCancelLiveOrder: (orderId: string) => Promise<void>;
  onRunScenario: (
    scenario: 'LL' | 'RR' | 'LR' | 'RL' | 'FIFO_SWEEP' | 'CANCEL_REMOVE'
  ) => Promise<OrderBookSnapshot>;
}

export function DsaLabPage({
  liveSnapshot,
  onPlaceLiveOrder,
  onCancelLiveOrder,
  onRunScenario,
}: DsaLabPageProps) {
  // Section 1: Live AVL Tree insertion/deletion controls
  const [treeSide, setTreeSide] = useState<Side>('BUY');
  const [treePrice, setTreePrice] = useState('1003');
  const [treeQty, setTreeQty] = useState('25');
  const [treeMsg, setTreeMsg] = useState<string | null>(null);
  const [treeErr, setTreeErr] = useState<string | null>(null);

  // Section 2: FIFO Queue Inspector selection
  const [selectedQueueKey, setSelectedQueueKey] = useState<string>('');
  const [fifoStatus, setFifoStatus] = useState<string | null>(null);

  // Section 3: Hash Map lookup
  const [lookupId, setLookupId] = useState('');
  const [lookupResult, setLookupResult] = useState<{
    found: boolean;
    orderId: string;
    entry: HashMapEntryView | null;
  } | null>(null);

  // Section 4 & 5: Isolated dual-engine Lab snapshot
  const [lab, setLab] = useState<LabSnapshot | null>(null);
  const [labSide, setLabSide] = useState<Side>('BUY');
  const [labOrderId, setLabOrderId] = useState('TRY-1');
  const [labPrice, setLabPrice] = useState('1005');
  const [labQty, setLabQty] = useState('35');
  const [labErr, setLabErr] = useState<string | null>(null);
  const [labSeq, setLabSeq] = useState(2);

  // Section 6: Real automated test suite runner
  const [testReport, setTestReport] = useState<VerificationSuiteReport | null>(null);
  const [runningTests, setRunningTests] = useState(false);

  const loadLabState = useCallback(async () => {
    try {
      const res = await fetch('/api/dsa-lab/state');
      if (res.ok) {
        setLab(await res.json());
      }
    } catch {
      // Handled gracefully when lab section shows empty/retry state
    }
  }, []);

  useEffect(() => {
    loadLabState();
  }, [loadLabState]);

  // All price levels from the actual live production order book
  const allLevels = useMemo(() => {
    const bids = liveSnapshot.bids.map((lvl) => ({ side: 'BUY' as Side, ...lvl }));
    const asks = liveSnapshot.asks.map((lvl) => ({ side: 'SELL' as Side, ...lvl }));
    return [...bids, ...asks];
  }, [liveSnapshot.bids, liveSnapshot.asks]);

  const activeQueueLevel = useMemo(() => {
    if (allLevels.length === 0) return null;
    const found = allLevels.find((l) => `${l.side}:${l.price}` === selectedQueueKey);
    if (found) return found;
    // Default to the level with the most orders so FIFO queue is immediately rich
    return [...allLevels].sort((a, b) => b.orderCount - a.orderCount)[0];
  }, [allLevels, selectedQueueKey]);

  const latestRotations = useMemo(() => {
    const last = [...liveSnapshot.recentSteps]
      .reverse()
      .find((s) => s.type.startsWith('ROTATE_') && s.rotationNodes?.length);
    return last ? { side: last.side, nodes: last.rotationNodes!, title: last.title } : null;
  }, [liveSnapshot.recentSteps]);

  // Section 1 handlers (operating directly on live production OptimizedOrderBook)
  const handleInsertPriceLevel = async (e: FormEvent) => {
    e.preventDefault();
    setTreeErr(null);
    setTreeMsg(null);
    const price = Number(treePrice);
    const qty = Number(treeQty);
    if (!Number.isInteger(price) || price <= 0 || !Number.isInteger(qty) || qty <= 0) {
      setTreeErr('Price and quantity must be positive integers.');
      return;
    }
    try {
      const id = `AVL-${Date.now().toString().slice(-5)}`;
      const res = await onPlaceLiveOrder({ orderId: id, side: treeSide, price, quantity: qty });
      setTreeMsg(
        `Inserted ${treeSide} ${id} @ ${price} (qty ${qty}) · ${res.rotations} AVL rotation(s), ${res.operationsPerformed} ops, filled ${res.filledQty}, remaining ${res.remainingQty}.`
      );
    } catch (err) {
      setTreeErr(err instanceof Error ? err.message : 'Failed to insert order.');
    }
  };

  const handleDeletePriceLevel = async (side: Side, price: number) => {
    setTreeErr(null);
    setTreeMsg(null);
    const lvl = (side === 'BUY' ? liveSnapshot.bids : liveSnapshot.asks).find((l) => l.price === price);
    if (!lvl) return;
    try {
      for (const ord of lvl.orders) {
        await onCancelLiveOrder(ord.orderId);
      }
      setTreeMsg(`Removed ${side} price level ${price} by cancelling ${lvl.orders.length} resting order(s).`);
    } catch (err) {
      setTreeErr(err instanceof Error ? err.message : 'Failed to remove price level.');
    }
  };

  // Section 2 handlers (real enqueue, partial fill/dequeue, and middle cancel)
  const handleFifoEnqueue = async () => {
    if (!activeQueueLevel) return;
    setFifoStatus(null);
    try {
      const id = `Q-${Date.now().toString().slice(-5)}`;
      const res = await onPlaceLiveOrder({
        orderId: id,
        side: activeQueueLevel.side,
        price: activeQueueLevel.price,
        quantity: 15,
      });
      setFifoStatus(`Enqueued ${id} (qty 15) at tail of ${activeQueueLevel.side} @ ${activeQueueLevel.price} (${res.operationsPerformed} ops).`);
    } catch (err) {
      setFifoStatus(err instanceof Error ? err.message : 'Enqueue failed.');
    }
  };

  const handleFifoFillFront = async (qty: number) => {
    if (!activeQueueLevel || activeQueueLevel.orders.length === 0) return;
    setFifoStatus(null);
    try {
      const oppSide: Side = activeQueueLevel.side === 'BUY' ? 'SELL' : 'BUY';
      const id = `FILL-${Date.now().toString().slice(-5)}`;
      const res = await onPlaceLiveOrder({
        orderId: id,
        side: oppSide,
        price: activeQueueLevel.price,
        quantity: qty,
      });
      const firstTrade = res.trades[0];
      setFifoStatus(
        firstTrade
          ? `Executed ${firstTrade.quantity} against front FIFO order ${firstTrade.restingOrderId} @ resting price ${firstTrade.price}.`
          : `Placed ${oppSide} ${id} @ ${activeQueueLevel.price}.`
      );
    } catch (err) {
      setFifoStatus(err instanceof Error ? err.message : 'Fill failed.');
    }
  };

  const handleCancelMiddle = async () => {
    if (!activeQueueLevel || activeQueueLevel.orders.length < 2) return;
    const midIdx = Math.floor(activeQueueLevel.orders.length / 2);
    const target = activeQueueLevel.orders[midIdx];
    setFifoStatus(null);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(target.orderId)}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Cancel failed.');
      const cr = data.result;
      setFifoStatus(
        `Cancelled middle node ${target.orderId} directly via Hash Map pointer — ${cr.ordersScanned} orders scanned, ${cr.operationsPerformed} total ops.`
      );
    } catch (err) {
      setFifoStatus(err instanceof Error ? err.message : 'Middle cancel failed.');
    }
  };

  // Section 3 handler (real O(1) Hash Map lookup)
  const handleLookup = async (e: FormEvent) => {
    e.preventDefault();
    const id = lookupId.trim();
    if (!id) return;
    const res = await fetch(`/api/dsa-lab/lookup/${encodeURIComponent(id)}`);
    if (res.ok) {
      setLookupResult(await res.json());
    }
  };

  // Section 4 & 5 handlers (isolated dual-engine Lab)
  const handleLabSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLabErr(null);
    const res = await fetch('/api/dsa-lab/order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId: labOrderId.trim(),
        side: labSide,
        price: Number(labPrice),
        quantity: Number(labQty),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setLabErr(data?.error || 'Failed to submit lab order.');
      return;
    }
    setLab(data);
    setLabSeq((s) => s + 1);
    setLabOrderId(`TRY-${labSeq}`);
  };

  const handleLabCancel = async (orderId: string) => {
    setLabErr(null);
    const res = await fetch('/api/dsa-lab/cancel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId }),
    });
    const data = await res.json();
    if (!res.ok) {
      setLabErr(data?.error || 'Failed to cancel lab order.');
      return;
    }
    setLab(data);
  };

  const handleLabReset = async () => {
    setLabErr(null);
    const res = await fetch('/api/dsa-lab/reset', { method: 'POST' });
    if (res.ok) setLab(await res.json());
  };

  const handleLabSeed = async () => {
    setLabErr(null);
    const res = await fetch('/api/dsa-lab/seed-sample', { method: 'POST' });
    if (res.ok) setLab(await res.json());
  };

  // Section 6 handler (real shared automated verification suite)
  const handleRunTests = async () => {
    setRunningTests(true);
    try {
      const res = await fetch('/api/dsa-lab/run-tests', { method: 'POST' });
      if (res.ok) {
        setTestReport(await res.json());
      }
    } finally {
      setRunningTests(false);
    }
  };

  return (
    <div className="space-y-8 animate-subtle-in">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-100">
          DSA Concepts Lab
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Live inspection and verification of the exact AVL Trees, doubly-linked FIFO queues, Hash Map index, and Naive vs. Optimized matching engines running inside MatchBook.
        </p>
      </div>

      {/* SECTION 1: AVL TREE VISUALIZATION */}
      <section className="bg-[#0e1420] border border-[#1e293b] rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#161f30] pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              1. AVL Tree Visualization (Live Engine State)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Each node is a real integer price level showing price key, height (<span className="font-mono">h</span>), and balance factor (<span className="font-mono">bf</span>). Best Bid (max) and Best Ask (min) are highlighted.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['LL', 'RR', 'LR', 'RL'] as const).map((rot) => (
              <button
                key={rot}
                type="button"
                onClick={() => onRunScenario(rot)}
                className="px-2.5 py-1.5 rounded bg-[#141c2c] border border-[#1e293b] text-xs font-mono text-slate-200 hover:border-[#38bdf8] transition-colors"
              >
                {rot} Rotation
              </button>
            ))}
          </div>
        </div>

        {/* Insert & Delete price-level controls */}
        <form onSubmit={handleInsertPriceLevel} className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Side</label>
            <select
              value={treeSide}
              onChange={(e) => setTreeSide(e.target.value as Side)}
              className="bg-[#080c14] border border-[#1e293b] rounded px-2.5 py-1.5 text-xs font-mono text-slate-100"
            >
              <option value="BUY">BUY</option>
              <option value="SELL">SELL</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Price Tick</label>
            <input
              type="text"
              inputMode="numeric"
              value={treePrice}
              onChange={(e) => setTreePrice(e.target.value)}
              className="w-24 bg-[#080c14] border border-[#1e293b] rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Qty</label>
            <input
              type="text"
              inputMode="numeric"
              value={treeQty}
              onChange={(e) => setTreeQty(e.target.value)}
              className="w-20 bg-[#080c14] border border-[#1e293b] rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#38bdf8] text-[#05131f] text-xs font-semibold hover:bg-sky-300"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Insert Node</span>
          </button>
          {latestRotations && (
            <span className="text-xs font-mono text-[#38bdf8] ml-auto">
              Last rotation: {latestRotations.title} ({latestRotations.nodes.join(', ')})
            </span>
          )}
        </form>

        {treeMsg && <div className="text-xs font-mono text-[#22c55e]">{treeMsg}</div>}
        {treeErr && <div className="text-xs font-mono text-[#ef4444]">{treeErr}</div>}

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-[#22c55e] font-semibold">BUY AVL Tree (Bids)</span>
              <span className="text-slate-400">
                Best Bid: {liveSnapshot.bestBid ?? '—'} · {liveSnapshot.bids.length} nodes
              </span>
            </div>
            <AVLTreeDiagram
              root={liveSnapshot.bidTree}
              side="BUY"
              bestPrice={liveSnapshot.bestBid}
              highlightedPrices={latestRotations?.side === 'BUY' ? latestRotations.nodes : []}
              onSelectNode={(n) => setSelectedQueueKey(`BUY:${n.price}`)}
            />
            {liveSnapshot.bids.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {liveSnapshot.bids.slice(0, 6).map((lvl) => (
                  <button
                    key={`del-b-${lvl.price}`}
                    type="button"
                    onClick={() => handleDeletePriceLevel('BUY', lvl.price)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#080c14] border border-[#1e293b] text-[11px] font-mono text-slate-400 hover:text-[#ef4444] hover:border-[#ef4444]/40"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Del {lvl.price}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-[#ef4444] font-semibold">SELL AVL Tree (Asks)</span>
              <span className="text-slate-400">
                Best Ask: {liveSnapshot.bestAsk ?? '—'} · {liveSnapshot.asks.length} nodes
              </span>
            </div>
            <AVLTreeDiagram
              root={liveSnapshot.askTree}
              side="SELL"
              bestPrice={liveSnapshot.bestAsk}
              highlightedPrices={latestRotations?.side === 'SELL' ? latestRotations.nodes : []}
              onSelectNode={(n) => setSelectedQueueKey(`SELL:${n.price}`)}
            />
            {liveSnapshot.asks.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {liveSnapshot.asks.slice(0, 6).map((lvl) => (
                  <button
                    key={`del-s-${lvl.price}`}
                    type="button"
                    onClick={() => handleDeletePriceLevel('SELL', lvl.price)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#080c14] border border-[#1e293b] text-[11px] font-mono text-slate-400 hover:text-[#ef4444] hover:border-[#ef4444]/40"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Del {lvl.price}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* SECTION 2: FIFO QUEUE VISUALIZATION */}
      <section className="bg-[#0e1420] border border-[#1e293b] rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#161f30] pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              2. FIFO Queue Visualization (Doubly Linked List)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Oldest order rests at HEAD (front) and executes first. Cancelling a middle node unlinks <span className="font-mono">prev ↔ next</span> directly without scanning the queue.
            </p>
          </div>
          <select
            value={activeQueueLevel ? `${activeQueueLevel.side}:${activeQueueLevel.price}` : ''}
            onChange={(e) => setSelectedQueueKey(e.target.value)}
            className="bg-[#080c14] border border-[#1e293b] rounded px-3 py-1.5 text-xs font-mono text-slate-100"
          >
            {allLevels.length === 0 ? (
              <option value="">No active price levels</option>
            ) : (
              allLevels.map((l) => (
                <option key={`${l.side}:${l.price}`} value={`${l.side}:${l.price}`}>
                  {l.side} @ {l.price} ({l.orderCount} orders)
                </option>
              ))
            )}
          </select>
        </div>

        {!activeQueueLevel ? (
          <div className="py-8 text-center text-sm text-slate-500 border border-dashed border-[#1e293b] rounded-md">
            Seed the book or insert an order above to inspect a live doubly-linked FIFO queue.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleFifoEnqueue}
                className="px-3 py-1.5 rounded bg-[#141c2c] border border-[#1e293b] text-xs font-medium text-slate-200 hover:border-[#22c55e]"
              >
                Enqueue +15 @ {activeQueueLevel.price}
              </button>
              <button
                type="button"
                onClick={() => handleFifoFillFront(10)}
                className="px-3 py-1.5 rounded bg-[#141c2c] border border-[#1e293b] text-xs font-medium text-[#22c55e] hover:border-[#22c55e]"
              >
                Partial Fill Front (10)
              </button>
              <button
                type="button"
                onClick={() =>
                  handleFifoFillFront(activeQueueLevel.orders[0]?.remainingQty ?? 10)
                }
                className="px-3 py-1.5 rounded bg-[#141c2c] border border-[#1e293b] text-xs font-medium text-[#38bdf8] hover:border-[#38bdf8]"
              >
                Dequeue Front (Full Fill)
              </button>
              <button
                type="button"
                onClick={handleCancelMiddle}
                disabled={activeQueueLevel.orders.length < 2}
                className="px-3 py-1.5 rounded bg-[#141c2c] border border-[#1e293b] text-xs font-medium text-[#ef4444] hover:border-[#ef4444] disabled:opacity-40"
              >
                Cancel Middle Node (O(1))
              </button>
            </div>

            {fifoStatus && (
              <div className="text-xs font-mono text-[#38bdf8]">{fifoStatus}</div>
            )}

            <div className="overflow-x-auto pb-2">
              <div className="inline-flex items-center gap-2.5 min-w-full">
                <span className="text-[11px] font-mono text-[#22c55e] shrink-0">HEAD (Oldest) →</span>
                {activeQueueLevel.orders.map((ord, idx) => {
                  const isMiddle =
                    activeQueueLevel.orders.length >= 3 &&
                    idx > 0 &&
                    idx < activeQueueLevel.orders.length - 1;
                  return (
                    <div key={ord.orderId} className="flex items-center gap-2.5 shrink-0">
                      <div
                        className={`px-3.5 py-2.5 rounded-md border font-mono text-xs tabular-nums min-w-[138px] ${
                          idx === 0
                            ? 'bg-[#22c55e]/10 border-[#22c55e]/50'
                            : isMiddle
                              ? 'bg-[#38bdf8]/8 border-[#38bdf8]/40'
                              : 'bg-[#080c14] border-[#1e293b]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-100">{ord.orderId}</span>
                          <span className="text-[10px] text-slate-500">#{idx + 1}</span>
                        </div>
                        <div className="mt-1 text-slate-300">
                          rem {ord.remainingQty} / {ord.quantity}
                        </div>
                        <div className="mt-0.5 text-[10px] text-slate-500">
                          seq {ord.sequence} · {ord.status}
                        </div>
                      </div>
                      {idx < activeQueueLevel.orders.length - 1 && (
                        <span className="text-slate-500 font-mono text-xs">⇄</span>
                      )}
                    </div>
                  );
                })}
                <span className="text-[11px] font-mono text-slate-500 shrink-0">← TAIL (Newest)</span>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* SECTION 3: HASH MAP VISUALIZATION */}
      <section className="bg-[#0e1420] border border-[#1e293b] rounded-lg overflow-hidden">
        <div className="p-5 border-b border-[#161f30] flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              3. Hash Map Visualization (Order ID → Queue Node Reference)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Direct O(1) dictionary used strictly for cancellation and lookup — entries vanish immediately on full fill or cancel.
            </p>
          </div>
          <form onSubmit={handleLookup} className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={lookupId}
                onChange={(e) => setLookupId(e.target.value)}
                placeholder="Lookup Order ID..."
                className="pl-8 pr-3 py-1.5 w-44 bg-[#080c14] border border-[#1e293b] rounded text-xs font-mono text-slate-100"
              />
            </div>
            <button
              type="submit"
              className="px-3 py-1.5 rounded bg-[#141c2c] border border-[#1e293b] text-xs font-medium text-slate-200 hover:border-[#38bdf8]"
            >
              Lookup
            </button>
          </form>
        </div>

        {lookupResult && (
          <div className="px-5 py-2.5 bg-[#080c14] border-b border-[#161f30] text-xs font-mono">
            {lookupResult.found && lookupResult.entry ? (
              <span className="text-[#22c55e]">
                FOUND {lookupResult.orderId} → &#123; side: {lookupResult.entry.side}, price: {lookupResult.entry.price}, queuePos: {lookupResult.entry.queuePosition}, remaining: {lookupResult.entry.remainingQty} &#125;
              </span>
            ) : (
              <span className="text-[#ef4444]">
                NOT FOUND: "{lookupResult.orderId}" is not active in the Hash Map (filled, cancelled, or never placed).
              </span>
            )}
          </div>
        )}

        <div className="max-h-64 overflow-y-auto overflow-x-auto">
          <table className="w-full text-xs font-mono tabular-nums">
            <thead>
              <tr className="bg-[#0b101b] text-slate-400 border-b border-[#161f30]">
                <th className="text-left px-5 py-2 font-medium">Hash Key (Order ID)</th>
                <th className="text-left px-3 py-2 font-medium">Side</th>
                <th className="text-right px-3 py-2 font-medium">Node Price</th>
                <th className="text-right px-3 py-2 font-medium">Queue Ptr</th>
                <th className="text-right px-3 py-2 font-medium">Remaining</th>
                <th className="text-right px-5 py-2 font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#161f30]">
              {liveSnapshot.hashMap.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-6 text-center font-sans text-slate-500">
                    Hash Map is empty.
                  </td>
                </tr>
              ) : (
                liveSnapshot.hashMap.map((entry) => {
                  const isHit = lookupResult?.found && lookupResult.orderId === entry.orderId;
                  return (
                    <tr
                      key={entry.orderId}
                      className={isHit ? 'bg-[#38bdf8]/12' : 'hover:bg-[#141c2c]/60'}
                    >
                      <td className="px-5 py-2 text-[#38bdf8] font-medium">{entry.orderId}</td>
                      <td className={`px-3 py-2 ${entry.side === 'BUY' ? 'text-[#22c55e]' : 'text-[#ef4444]'}`}>
                        {entry.side}
                      </td>
                      <td className="px-3 py-2 text-right text-slate-100">{entry.price}</td>
                      <td className="px-3 py-2 text-right text-slate-400">
                        node[{entry.queuePosition}]
                      </td>
                      <td className="px-3 py-2 text-right text-slate-200">{entry.remainingQty}</td>
                      <td className="px-5 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => onCancelLiveOrder(entry.orderId)}
                          className="font-sans text-[#ef4444] hover:text-red-300"
                        >
                          Cancel via Ptr
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* SECTION 4 & SECTION 5: NAIVE VS OPTIMIZED + INTERACTIVE EXAMPLE */}
      <section className="bg-[#0e1420] border border-[#1e293b] rounded-lg p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#161f30] pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              4. Naive vs. Optimized &amp; 5. Interactive Dual-Engine Trace
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Every order below runs on both the real Naive array book and the real Optimized AVL + FIFO + Hash Map book in lockstep.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleLabSeed}
              className="px-3 py-1.5 rounded bg-[#141c2c] border border-[#1e293b] text-xs font-medium text-slate-200 hover:border-[#38bdf8]"
            >
              Load Sample Stream
            </button>
            <button
              type="button"
              onClick={handleLabReset}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-[#141c2c] border border-[#1e293b] text-xs font-medium text-slate-300 hover:text-[#ef4444]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Lab</span>
            </button>
          </div>
        </div>

        {/* Section 4 side-by-side comparison cards */}
        {lab && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-[#080c14] border border-[#1e293b] rounded-md p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-[#ef4444]">Naive (Arrays + Linear Scan)</span>
                <span className="text-xs font-mono text-slate-500">O(N) match / cancel</span>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs font-mono tabular-nums">
                <span className="text-slate-400 font-sans">Orders Scanned</span>
                <span className="text-right text-slate-100">{lab.naiveMetrics.ordersScanned.toLocaleString()}</span>
                <span className="text-slate-400 font-sans">Operations</span>
                <span className="text-right text-slate-100">{lab.naiveMetrics.operationsPerformed.toLocaleString()}</span>
                <span className="text-slate-400 font-sans">Lookup Strategy</span>
                <span className="text-right text-slate-300">Linear array scan</span>
                <span className="text-slate-400 font-sans">Execution Time</span>
                <span className="text-right text-slate-100">{(lab.naiveMetrics.totalTimeMs * 1000).toFixed(1)} μs</span>
                <span className="text-slate-400 font-sans">Trades / Resting</span>
                <span className="text-right text-slate-200">
                  {lab.naiveMetrics.executedTrades} / {lab.naiveMetrics.remainingOrders}
                </span>
              </div>
            </div>

            <div className="bg-[#080c14] border border-[#1e293b] rounded-md p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-[#22c55e]">Optimized (AVL + FIFO + Hash Map)</span>
                <span className="text-xs font-mono text-slate-500">O(log P) / O(1) cancel</span>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs font-mono tabular-nums">
                <span className="text-slate-400 font-sans">Orders Scanned</span>
                <span className="text-right text-[#22c55e] font-semibold">{lab.optimizedMetrics.ordersScanned.toLocaleString()}</span>
                <span className="text-slate-400 font-sans">Tree / Engine Ops</span>
                <span className="text-right text-[#22c55e] font-semibold">
                  {lab.optimizedMetrics.operationsPerformed.toLocaleString()} ({lab.optimizedMetrics.rotations} rot)
                </span>
                <span className="text-slate-400 font-sans">Hash Map Lookups</span>
                <span className="text-right text-slate-300">{lab.optimizedMetrics.hashLookups.toLocaleString()} (O(1))</span>
                <span className="text-slate-400 font-sans">Execution Time</span>
                <span className="text-right text-slate-100">{(lab.optimizedMetrics.totalTimeMs * 1000).toFixed(1)} μs</span>
                <span className="text-slate-400 font-sans">State Equivalence</span>
                <span className={`text-right font-semibold ${lab.tradesIdentical && lab.booksIdentical ? 'text-[#22c55e]' : 'text-[#ef4444]'}`}>
                  {lab.tradesIdentical && lab.booksIdentical ? 'IDENTICAL' : 'MISMATCH'}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Section 5 interactive submission */}
        <form onSubmit={handleLabSubmit} className="flex flex-wrap items-end gap-3 pt-1">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Side</label>
            <select
              value={labSide}
              onChange={(e) => setLabSide(e.target.value as Side)}
              className="bg-[#080c14] border border-[#1e293b] rounded px-2.5 py-1.5 text-xs font-mono text-slate-100"
            >
              <option value="BUY">BUY</option>
              <option value="SELL">SELL</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Order ID</label>
            <input
              type="text"
              value={labOrderId}
              onChange={(e) => setLabOrderId(e.target.value)}
              className="w-28 bg-[#080c14] border border-[#1e293b] rounded px-2.5 py-1.5 text-xs font-mono text-slate-100"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Limit Price</label>
            <input
              type="text"
              inputMode="numeric"
              value={labPrice}
              onChange={(e) => setLabPrice(e.target.value)}
              className="w-24 bg-[#080c14] border border-[#1e293b] rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Quantity</label>
            <input
              type="text"
              inputMode="numeric"
              value={labQty}
              onChange={(e) => setLabQty(e.target.value)}
              className="w-20 bg-[#080c14] border border-[#1e293b] rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-[#22c55e] text-[#05120a] text-xs font-semibold hover:bg-[#16a34a]"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Run in Both Engines</span>
          </button>
          {lab?.hashMap.slice(0, 3).map((e) => (
            <button
              key={`lc-${e.orderId}`}
              type="button"
              onClick={() => handleLabCancel(e.orderId)}
              className="px-2.5 py-1.5 rounded bg-[#080c14] border border-[#1e293b] text-[11px] font-mono text-[#ef4444] hover:border-[#ef4444]/40"
            >
              Cancel {e.orderId}
            </button>
          ))}
        </form>

        {labErr && <div className="text-xs text-[#ef4444]">{labErr}</div>}

        {/* Step-by-step matching log */}
        {lab && (
          <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
            {lab.eventLog.length === 0 ? (
              <div className="text-xs text-slate-500 py-6 text-center border border-dashed border-[#1e293b] rounded">
                No events recorded yet. Submit an order or load the sample stream.
              </div>
            ) : (
              lab.eventLog.map((entry) => (
                <div
                  key={entry.stepNumber}
                  className="bg-[#080c14] border border-[#161f30] rounded-md px-4 py-2.5 text-xs space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
                    <span className="text-slate-100 font-semibold">
                      #{entry.stepNumber}{' '}
                      {entry.event.type === 'PLACE'
                        ? `${entry.event.side} ${entry.event.orderId} · ${entry.event.quantity} @ ${entry.event.price}`
                        : `CANCEL ${entry.event.orderId}`}
                    </span>
                    <span className="text-slate-400 tabular-nums">
                      Status {entry.incomingStatus} · Rem {entry.incomingRemainingQty} · Scanned:{' '}
                      <span className="text-[#ef4444]">{entry.naiveOrdersScanned}</span> vs{' '}
                      <span className="text-[#22c55e]">{entry.optimizedOrdersScanned}</span> ·{' '}
                      {entry.identicalTrades && entry.identicalBook ? (
                        <span className="text-[#22c55e]">MATCHED</span>
                      ) : (
                        <span className="text-[#ef4444]">DIFF</span>
                      )}
                    </span>
                  </div>
                  {entry.priceComparisons.map((line, i) => (
                    <div key={i} className="font-mono text-[11px] text-slate-400">
                      {line}
                    </div>
                  ))}
                </div>
              ))
            )}
          </div>
        )}
      </section>

      {/* SECTION 6: AUTOMATED TESTING */}
      <section className="bg-[#0e1420] border border-[#1e293b] rounded-lg overflow-hidden">
        <div className="p-5 border-b border-[#161f30] flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              6. Automated Verification Test Suite
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Executes the exact production test suite (shared with <span className="font-mono">npm test</span>) against live AVL Tree, FIFO Queue, Hash Map, Naive, and Optimized implementations.
            </p>
          </div>
          <button
            type="button"
            onClick={handleRunTests}
            disabled={runningTests}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#38bdf8] text-[#05131f] text-xs font-semibold hover:bg-sky-300 disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{runningTests ? 'Running Tests...' : 'Run Automated Tests'}</span>
          </button>
        </div>

        {!testReport ? (
          <div className="px-5 py-10 text-center text-sm text-slate-500">
            Click &ldquo;Run Automated Tests&rdquo; to execute all 10 verification cases covering rotations, deletion, FIFO, middle-node cancellation, Hash Map consistency, price-time priority, partial/complete fills, and engine equivalence.
          </div>
        ) : (
          <div>
            <div className="px-5 py-3 bg-[#080c14] border-b border-[#161f30] flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
              <span className={testReport.failed === 0 ? 'text-[#22c55e] font-semibold' : 'text-[#ef4444] font-semibold'}>
                {testReport.passed} / {testReport.total} PASSED ({testReport.failed} failed)
              </span>
              <span className="text-slate-400">
                Total duration: {testReport.totalDurationMs.toFixed(2)} ms
              </span>
            </div>
            <div className="divide-y divide-[#161f30]">
              {testReport.results.map((t) => (
                <div key={t.name} className="px-5 py-3 flex items-start justify-between gap-4">
                  <div className="flex items-start gap-2.5 min-w-0">
                    {t.passed ? (
                      <CheckCircle2 className="w-4 h-4 text-[#22c55e] shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-[#ef4444] shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-100">
                        {t.name}{' '}
                        <span className="text-slate-500 font-normal">· {t.category}</span>
                      </div>
                      <div className={`mt-0.5 text-[11px] font-mono ${t.passed ? 'text-slate-400' : 'text-[#ef4444]'}`}>
                        {t.passed ? t.detail : t.error}
                      </div>
                    </div>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
                    {t.durationMs.toFixed(2)} ms
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
