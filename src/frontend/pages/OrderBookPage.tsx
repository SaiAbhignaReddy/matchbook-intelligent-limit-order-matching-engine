import { useState } from 'react';
import { ChevronDown, ChevronRight, X } from 'lucide-react';
import { OrderBookSnapshot, PriceLevelSummary, Side } from '../../engine/models/types';

interface OrderBookPageProps {
  snapshot: OrderBookSnapshot;
  onCancelOrder: (orderId: string) => Promise<unknown>;
}

interface BookSidePanelProps {
  side: Side;
  levels: PriceLevelSummary[];
  bestPrice: number | null;
  maxQty: number;
  onCancelOrder: (orderId: string) => Promise<unknown>;
}

function BookSidePanel({ side, levels, bestPrice, maxQty, onCancelOrder }: BookSidePanelProps) {
  const [expanded, setExpanded] = useState<Record<number, boolean>>(() => {
    const init: Record<number, boolean> = {};
    for (const lvl of levels.slice(0, 3)) {
      init[lvl.price] = true;
    }
    return init;
  });

  const isBuy = side === 'BUY';
  const accentText = isBuy ? 'text-[#22c55e]' : 'text-[#ef4444]';
  const depthBg = isBuy ? 'bg-[#22c55e]/12' : 'bg-[#ef4444]/12';

  const toggle = (price: number) => {
    setExpanded((prev) => ({ ...prev, [price]: !prev[price] }));
  };

  return (
    <section className="bg-[#0e1420] border border-[#1e293b] rounded-lg overflow-hidden">
      <div className="px-5 py-4 border-b border-[#1e293b] flex items-center justify-between gap-4">
        <div>
          <h2 className={`text-base font-semibold ${accentText}`}>
            {isBuy ? 'BUY Order Book (Bids)' : 'SELL Order Book (Asks)'}
          </h2>
          <p className="text-xs text-slate-400">
            {isBuy ? 'Highest price priority (AVL max)' : 'Lowest price priority (AVL min)'} · FIFO queue within each level
          </p>
        </div>
        <div className="text-right font-mono tabular-nums">
          <div className="text-xs text-slate-500">{isBuy ? 'Best Bid' : 'Best Ask'}</div>
          <div className={`text-lg font-semibold ${accentText}`}>{bestPrice ?? '—'}</div>
        </div>
      </div>

      {levels.length === 0 ? (
        <div className="px-5 py-10 text-center text-sm text-slate-500">
          No resting {side} price levels in the book.
        </div>
      ) : (
        <div className="divide-y divide-[#161f30]">
          <div className="grid grid-cols-12 px-5 py-2 text-xs text-slate-400 bg-[#0b101b]">
            <span className="col-span-4">Price Level</span>
            <span className="col-span-3 text-right">Orders</span>
            <span className="col-span-5 text-right">Remaining Qty</span>
          </div>

          {levels.map((lvl) => {
            const isOpen = expanded[lvl.price] ?? false;
            const isBest = lvl.price === bestPrice;
            const widthPct = Math.min(100, (lvl.totalQty / maxQty) * 100);

            return (
              <div key={`${side}-${lvl.price}`}>
                <button
                  type="button"
                  onClick={() => toggle(lvl.price)}
                  className="relative w-full grid grid-cols-12 items-center px-5 py-2.5 text-xs font-mono tabular-nums hover:bg-[#141c2c]/60 transition-colors text-left"
                >
                  <div
                    className={`absolute inset-y-0 ${isBuy ? 'right-0' : 'left-0'} ${depthBg} pointer-events-none`}
                    style={{ width: `${widthPct}%` }}
                  />
                  <div className="relative col-span-4 flex items-center gap-2">
                    {isOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    )}
                    <span className={`font-semibold ${accentText}`}>{lvl.price}</span>
                    {isBest && (
                      <span className="text-[11px] font-sans text-slate-300">
                        · {isBuy ? 'Best Bid' : 'Best Ask'}
                      </span>
                    )}
                  </div>
                  <span className="relative col-span-3 text-right text-slate-400">
                    {lvl.orderCount}
                  </span>
                  <span className="relative col-span-5 text-right text-slate-100 font-medium">
                    {lvl.totalQty}
                  </span>
                </button>

                {isOpen && (
                  <div className="bg-[#080c14] border-t border-[#161f30] px-5 py-2.5 space-y-1.5">
                    <div className="text-[11px] text-slate-500 mb-1">
                      FIFO Queue (HEAD executes first)
                    </div>
                    {lvl.orders.map((order, idx) => (
                      <div
                        key={order.orderId}
                        className="flex items-center justify-between gap-3 px-3 py-1.5 rounded bg-[#0e1420] border border-[#161f30] text-xs font-mono tabular-nums"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="text-slate-500">#{idx + 1}</span>
                          <span className="text-slate-100 font-medium truncate">{order.orderId}</span>
                          <span className="text-slate-500 hidden sm:inline">seq {order.sequence}</span>
                          <span className="text-slate-400 hidden md:inline">{order.status}</span>
                        </div>
                        <div className="flex items-center gap-4 shrink-0">
                          <span className="text-slate-200">
                            {order.remainingQty} <span className="text-slate-500">/ {order.quantity}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => onCancelOrder(order.orderId)}
                            className="inline-flex items-center gap-1 text-xs font-sans text-[#ef4444] hover:text-red-300"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Cancel</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function OrderBookPage({ snapshot, onCancelOrder }: OrderBookPageProps) {
  const maxQty = Math.max(
    1,
    ...snapshot.bids.map((l) => l.totalQty),
    ...snapshot.asks.map((l) => l.totalQty)
  );

  return (
    <div className="space-y-6 animate-subtle-in">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-100">Order Book</h1>
          <p className="mt-1 text-sm text-slate-400">
            Separate BUY and SELL books grouped by integer price level with FIFO doubly-linked queue ordering and O(1) Hash Map cancellation.
          </p>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-400">
          Spread: <strong className="text-[#38bdf8]">{snapshot.spread ?? '—'}</strong> · Active Orders:{' '}
          <strong className="text-slate-100">{snapshot.metrics.activeOrderCount}</strong>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
        <BookSidePanel
          side="BUY"
          levels={snapshot.bids}
          bestPrice={snapshot.bestBid}
          maxQty={maxQty}
          onCancelOrder={onCancelOrder}
        />
        <BookSidePanel
          side="SELL"
          levels={snapshot.asks}
          bestPrice={snapshot.bestAsk}
          maxQty={maxQty}
          onCancelOrder={onCancelOrder}
        />
      </div>
    </div>
  );
}
