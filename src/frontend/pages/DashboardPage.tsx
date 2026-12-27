import { ArrowRight } from 'lucide-react';
import { OrderBookSnapshot } from '../../engine/models/types';
import { MetricBlock } from '../components/MetricBlock';
import { DepthChart } from '../components/DepthChart';
import { PageId } from '../components/Sidebar';

interface DashboardPageProps {
  snapshot: OrderBookSnapshot;
  onNavigate: (page: PageId) => void;
}

export function DashboardPage({ snapshot, onNavigate }: DashboardPageProps) {
  const { metrics, bids, asks, trades } = snapshot;
  const maxLevelQty = Math.max(
    1,
    ...bids.slice(0, 8).map((l) => l.totalQty),
    ...asks.slice(0, 8).map((l) => l.totalQty)
  );

  return (
    <div className="space-y-6 animate-subtle-in">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-100">
            Trading Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Price-Time Priority order book driven by self-balancing AVL Trees, doubly-linked FIFO queues, and a Hash Map index.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('place')}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium bg-[#22c55e] text-[#05120a] hover:bg-[#16a34a] transition-colors whitespace-nowrap"
        >
          <span>Place Order</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* Top KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <MetricBlock
          label="Best Bid"
          value={metrics.bestBid !== null ? metrics.bestBid.toLocaleString() : '—'}
          sublabel={`${metrics.bidPriceLevels} price levels`}
          tone="bid"
        />
        <MetricBlock
          label="Best Ask"
          value={metrics.bestAsk !== null ? metrics.bestAsk.toLocaleString() : '—'}
          sublabel={`${metrics.askPriceLevels} price levels`}
          tone="ask"
        />
        <MetricBlock
          label="Market Spread"
          value={metrics.spread !== null ? metrics.spread.toLocaleString() : '—'}
          sublabel="integer ticks"
          tone="accent"
        />
        <MetricBlock
          label="Active Orders"
          value={metrics.activeOrderCount.toLocaleString()}
          sublabel={`${metrics.activeBuyCount} bid · ${metrics.activeSellCount} ask`}
        />
        <MetricBlock
          label="Executed Trades"
          value={metrics.totalExecutedTrades.toLocaleString()}
          sublabel={`${metrics.totalTradedVolume.toLocaleString()} total qty`}
          tone="bid"
        />
        <MetricBlock
          label="AVL Rotations"
          value={metrics.rotations.toLocaleString()}
          sublabel={`${metrics.operationsPerformed.toLocaleString()} engine ops`}
        />
      </div>

      {/* Depth chart & summary */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="xl:col-span-2 bg-[#0e1420] border border-[#1e293b] rounded-lg p-5">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Cumulative Market Depth</h2>
              <p className="text-xs text-slate-400">Resting integer quantity aggregated across AVL price levels</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('book')}
              className="text-xs font-medium text-[#38bdf8] hover:text-sky-300 whitespace-nowrap"
            >
              Open Full Book
            </button>
          </div>
          <DepthChart bids={bids} asks={asks} height={240} />
        </section>

        <section className="bg-[#0e1420] border border-[#1e293b] rounded-lg p-5 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-4">
            <h2 className="text-base font-semibold text-slate-100">Top of Book</h2>
            <span className="text-xs font-mono text-slate-500">FIFO Depth</span>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs font-medium text-slate-500 pb-2 border-b border-[#161f30]">
            <span>Bid Qty · Price</span>
            <span className="text-right">Price · Ask Qty</span>
          </div>

          <div className="grid grid-cols-2 gap-3 flex-1 pt-2">
            {/* Bids */}
            <div className="space-y-1.5">
              {bids.length === 0 ? (
                <div className="text-xs text-slate-600 py-4">No bids</div>
              ) : (
                bids.slice(0, 8).map((lvl) => (
                  <div
                    key={`b-${lvl.price}`}
                    className="relative flex items-center justify-between px-2 py-1 rounded text-xs font-mono tabular-nums overflow-hidden"
                  >
                    <div
                      className="absolute inset-y-0 right-0 bg-[#22c55e]/12"
                      style={{ width: `${Math.min(100, (lvl.totalQty / maxLevelQty) * 100)}%` }}
                    />
                    <span className="relative text-slate-300">{lvl.totalQty}</span>
                    <span className="relative text-[#22c55e] font-medium">{lvl.price}</span>
                  </div>
                ))
              )}
            </div>

            {/* Asks */}
            <div className="space-y-1.5">
              {asks.length === 0 ? (
                <div className="text-xs text-slate-600 py-4 text-right">No asks</div>
              ) : (
                asks.slice(0, 8).map((lvl) => (
                  <div
                    key={`a-${lvl.price}`}
                    className="relative flex items-center justify-between px-2 py-1 rounded text-xs font-mono tabular-nums overflow-hidden"
                  >
                    <div
                      className="absolute inset-y-0 left-0 bg-[#ef4444]/12"
                      style={{ width: `${Math.min(100, (lvl.totalQty / maxLevelQty) * 100)}%` }}
                    />
                    <span className="relative text-[#ef4444] font-medium">{lvl.price}</span>
                    <span className="relative text-slate-300">{lvl.totalQty}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Recent executed trades */}
      <section className="bg-[#0e1420] border border-[#1e293b] rounded-lg overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#1e293b]">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Recent Executed Trades</h2>
            <p className="text-xs text-slate-400">All executions clear at the resting order&apos;s limit price</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="text-xs font-medium text-[#38bdf8] hover:text-sky-300 whitespace-nowrap"
          >
            View All History
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-slate-400 border-b border-[#161f30] bg-[#0b101b]">
                <th className="text-left font-medium px-5 py-2.5">Trade ID</th>
                <th className="text-left font-medium px-4 py-2.5">Buy Order</th>
                <th className="text-left font-medium px-4 py-2.5">Sell Order</th>
                <th className="text-left font-medium px-4 py-2.5">Resting Side</th>
                <th className="text-right font-medium px-4 py-2.5">Execution Price</th>
                <th className="text-right font-medium px-5 py-2.5">Quantity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#161f30] font-mono text-xs tabular-nums">
              {trades.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center font-sans text-sm text-slate-500">
                    No trades executed yet. Place a crossing BUY or SELL order to trigger Price-Time Priority matching.
                  </td>
                </tr>
              ) : (
                trades.slice(0, 10).map((t) => {
                  const restingIsSell = t.aggressorSide === 'BUY';
                  return (
                    <tr key={t.tradeId} className="hover:bg-[#141c2c]/60 transition-colors">
                      <td className="px-5 py-2.5 text-slate-300">{t.tradeId}</td>
                      <td className="px-4 py-2.5 text-[#22c55e]">{t.buyOrderId}</td>
                      <td className="px-4 py-2.5 text-[#ef4444]">{t.sellOrderId}</td>
                      <td className="px-4 py-2.5 text-slate-400">
                        {restingIsSell ? 'SELL' : 'BUY'} · {t.restingOrderId}
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-100 font-medium">{t.price}</td>
                      <td className="px-5 py-2.5 text-right text-slate-200">{t.quantity}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
