import { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { OrderBookSnapshot } from '../../engine/models/types';

type HistoryTab = 'ACTIVE' | 'PARTIAL' | 'FILLED' | 'CANCELLED' | 'TRADES';

interface HistoryPageProps {
  snapshot: OrderBookSnapshot;
  onCancelOrder: (orderId: string) => Promise<unknown>;
}

export function HistoryPage({ snapshot, onCancelOrder }: HistoryPageProps) {
  const [tab, setTab] = useState<HistoryTab>('ACTIVE');
  const [query, setQuery] = useState('');

  const counts = useMemo(() => {
    let active = 0;
    let partial = 0;
    let filled = 0;
    let cancelled = 0;
    for (const o of snapshot.orders) {
      if (o.status === 'ACTIVE') active += 1;
      else if (o.status === 'PARTIAL') partial += 1;
      else if (o.status === 'FILLED') filled += 1;
      else if (o.status === 'CANCELLED') cancelled += 1;
    }
    return { active, partial, filled, cancelled, trades: snapshot.trades.length };
  }, [snapshot.orders, snapshot.trades]);

  const normalizedQuery = query.trim().toLowerCase();

  const filteredOrders = useMemo(() => {
    if (tab === 'TRADES') return [];
    return snapshot.orders.filter((o) => {
      if (o.status !== tab) return false;
      if (!normalizedQuery) return true;
      return (
        o.orderId.toLowerCase().includes(normalizedQuery) ||
        String(o.price).includes(normalizedQuery) ||
        o.side.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [snapshot.orders, tab, normalizedQuery]);

  const filteredTrades = useMemo(() => {
    if (tab !== 'TRADES') return [];
    return snapshot.trades.filter((t) => {
      if (!normalizedQuery) return true;
      return (
        t.tradeId.toLowerCase().includes(normalizedQuery) ||
        t.buyOrderId.toLowerCase().includes(normalizedQuery) ||
        t.sellOrderId.toLowerCase().includes(normalizedQuery) ||
        String(t.price).includes(normalizedQuery)
      );
    });
  }, [snapshot.trades, tab, normalizedQuery]);

  const tabs: Array<{ id: HistoryTab; label: string; count: number }> = [
    { id: 'ACTIVE', label: 'Active', count: counts.active },
    { id: 'PARTIAL', label: 'Partially Filled', count: counts.partial },
    { id: 'FILLED', label: 'Completed', count: counts.filled },
    { id: 'CANCELLED', label: 'Cancelled', count: counts.cancelled },
    { id: 'TRADES', label: 'Trade History', count: counts.trades },
  ];

  return (
    <div className="space-y-6 animate-subtle-in">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-100">
          Order & Trade History
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Filter orders across every lifecycle state and inspect the immutable sequence of executed trades.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0b101b] border border-[#1e293b] rounded-md">
          {tabs.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-3 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#141c2c] text-slate-100 border border-[#2a3954]'
                    : 'text-slate-400 border border-transparent hover:text-slate-200'
                }`}
              >
                {item.label}{' '}
                <span className="font-mono tabular-nums text-slate-500 ml-1">{item.count}</span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by ID, side, or price..."
            className="w-full pl-9 pr-3 py-2 bg-[#0e1420] border border-[#1e293b] rounded-md text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#38bdf8]"
          />
        </div>
      </div>

      <section className="bg-[#0e1420] border border-[#1e293b] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          {tab === 'TRADES' ? (
            <table className="w-full text-xs font-mono tabular-nums">
              <thead>
                <tr className="bg-[#0b101b] text-slate-400 border-b border-[#1e293b]">
                  <th className="text-left px-5 py-3 font-medium">Trade ID</th>
                  <th className="text-left px-4 py-3 font-medium">Buy Order</th>
                  <th className="text-left px-4 py-3 font-medium">Sell Order</th>
                  <th className="text-left px-4 py-3 font-medium">Resting Order</th>
                  <th className="text-right px-4 py-3 font-medium">Execution Price</th>
                  <th className="text-right px-5 py-3 font-medium">Quantity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#161f30]">
                {filteredTrades.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center font-sans text-sm text-slate-500">
                      No matching trade records.
                    </td>
                  </tr>
                ) : (
                  filteredTrades.map((t) => (
                    <tr key={t.tradeId} className="hover:bg-[#141c2c]/60">
                      <td className="px-5 py-2.5 text-slate-300">{t.tradeId}</td>
                      <td className="px-4 py-2.5 text-[#22c55e]">{t.buyOrderId}</td>
                      <td className="px-4 py-2.5 text-[#ef4444]">{t.sellOrderId}</td>
                      <td className="px-4 py-2.5 text-slate-400">{t.restingOrderId}</td>
                      <td className="px-4 py-2.5 text-right text-slate-100 font-semibold">{t.price}</td>
                      <td className="px-5 py-2.5 text-right text-slate-200">{t.quantity}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-xs font-mono tabular-nums">
              <thead>
                <tr className="bg-[#0b101b] text-slate-400 border-b border-[#1e293b]">
                  <th className="text-left px-5 py-3 font-medium">Order ID</th>
                  <th className="text-left px-4 py-3 font-medium">Side</th>
                  <th className="text-right px-4 py-3 font-medium">Limit Price</th>
                  <th className="text-right px-4 py-3 font-medium">Remaining / Orig</th>
                  <th className="text-right px-4 py-3 font-medium">Sequence</th>
                  <th className="text-left px-4 py-3 font-medium">Status</th>
                  <th className="text-right px-5 py-3 font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#161f30]">
                {filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center font-sans text-sm text-slate-500">
                      No orders in {tab.toLowerCase()} state.
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map((o) => (
                    <tr key={o.orderId} className="hover:bg-[#141c2c]/60">
                      <td className="px-5 py-2.5 text-slate-100 font-medium">{o.orderId}</td>
                      <td className={`px-4 py-2.5 ${o.side === 'BUY' ? 'text-[#22c55e]' : 'text-[#ef4444]'}`}>
                        {o.side}
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-100">{o.price}</td>
                      <td className="px-4 py-2.5 text-right text-slate-300">
                        {o.remainingQty} / {o.quantity}
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-500">#{o.sequence}</td>
                      <td
                        className={`px-4 py-2.5 ${
                          o.status === 'FILLED'
                            ? 'text-[#22c55e]'
                            : o.status === 'CANCELLED'
                              ? 'text-[#ef4444]'
                              : o.status === 'PARTIAL'
                                ? 'text-amber-400'
                                : 'text-[#38bdf8]'
                        }`}
                      >
                        {o.status}
                      </td>
                      <td className="px-5 py-2.5 text-right">
                        {o.status === 'ACTIVE' || o.status === 'PARTIAL' ? (
                          <button
                            type="button"
                            onClick={() => onCancelOrder(o.orderId)}
                            className="inline-flex items-center gap-1 font-sans text-[#ef4444] hover:text-red-300"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Cancel</span>
                          </button>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
