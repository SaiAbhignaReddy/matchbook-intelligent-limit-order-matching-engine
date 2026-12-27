import { FormEvent, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, Shuffle } from 'lucide-react';
import { ExecutionResult, OrderBookSnapshot, OrderRequest, Side } from '../../engine/models/types';

interface PlaceOrderPageProps {
  snapshot: OrderBookSnapshot;
  onPlaceOrder: (req: OrderRequest) => Promise<ExecutionResult>;
  onCancelOrder: (orderId: string) => Promise<unknown>;
}

interface SubmissionRecord {
  result: ExecutionResult;
  preBestBid: number | null;
  preBestAsk: number | null;
}

function generateId(side: Side): string {
  const prefix = side === 'BUY' ? 'B' : 'S';
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${rand}`;
}

export function PlaceOrderPage({ snapshot, onPlaceOrder, onCancelOrder }: PlaceOrderPageProps) {
  const [side, setSide] = useState<Side>('BUY');
  const [orderId, setOrderId] = useState<string>(() => generateId('BUY'));
  const [priceStr, setPriceStr] = useState<string>(() =>
    snapshot.bestAsk !== null ? String(snapshot.bestAsk) : '1000'
  );
  const [qtyStr, setQtyStr] = useState<string>('25');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [lastSubmission, setLastSubmission] = useState<SubmissionRecord | null>(null);

  const handleSideChange = (nextSide: Side) => {
    setSide(nextSide);
    setOrderId((prev) =>
      prev.startsWith('B-') || prev.startsWith('S-') ? generateId(nextSide) : prev
    );
    if (nextSide === 'BUY' && snapshot.bestAsk !== null) {
      setPriceStr(String(snapshot.bestAsk));
    } else if (nextSide === 'SELL' && snapshot.bestBid !== null) {
      setPriceStr(String(snapshot.bestBid));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedId = orderId.trim();
    if (!trimmedId) {
      setFormError('Enter a unique order ID.');
      return;
    }

    if (!/^\d+$/.test(priceStr.trim())) {
      setFormError('Limit price must be a positive integer tick (no decimals).');
      return;
    }
    const price = Number(priceStr.trim());
    if (!Number.isInteger(price) || price <= 0) {
      setFormError('Limit price must be greater than zero.');
      return;
    }

    if (!/^\d+$/.test(qtyStr.trim())) {
      setFormError('Quantity must be a positive integer.');
      return;
    }
    const quantity = Number(qtyStr.trim());
    if (!Number.isInteger(quantity) || quantity <= 0) {
      setFormError('Quantity must be greater than zero.');
      return;
    }

    // Capture real pre-trade opposite prices before submitting to display exact comparison logic
    const preBestBid = snapshot.bestBid;
    const preBestAsk = snapshot.bestAsk;

    setSubmitting(true);
    try {
      const result = await onPlaceOrder({ orderId: trimmedId, side, price, quantity });
      setLastSubmission({ result, preBestBid, preBestAsk });
      setOrderId(generateId(side));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Order rejected.');
    } finally {
      setSubmitting(false);
    }
  };

  const activeResting = snapshot.orders.filter(
    (o) => o.status === 'ACTIVE' || o.status === 'PARTIAL'
  );

  // Live preview of matching condition based on current form input
  const parsedPrice = /^\d+$/.test(priceStr.trim()) ? Number(priceStr.trim()) : null;
  const oppBest = side === 'BUY' ? snapshot.bestAsk : snapshot.bestBid;
  const oppLabel = side === 'BUY' ? 'Best Ask' : 'Best Bid';
  const operator = side === 'BUY' ? '>=' : '<=';
  const previewMatches =
    parsedPrice !== null && oppBest !== null
      ? side === 'BUY'
        ? parsedPrice >= oppBest
        : parsedPrice <= oppBest
      : false;

  const lastResult = lastSubmission?.result ?? null;
  const outcomeKind = !lastResult
    ? null
    : lastResult.filledQty > 0 && lastResult.remainingQty === 0
      ? 'FULL'
      : lastResult.filledQty > 0 && lastResult.remainingQty > 0
        ? 'PARTIAL'
        : 'RESTING';

  // Compute running remaining quantity across each actual executed trade row
  const tradeRows = lastResult
    ? (() => {
        let runningRem = lastResult.order.quantity;
        return lastResult.trades.map((t) => {
          runningRem -= t.quantity;
          return {
            trade: t,
            remainingAfter: Math.max(0, runningRem),
          };
        });
      })()
    : [];

  // Exact failed comparison details for non-executed resting orders
  const failedComparison =
    lastSubmission && outcomeKind === 'RESTING'
      ? (() => {
          const ord = lastSubmission.result.order;
          const isBuy = ord.side === 'BUY';
          const preOpp = isBuy ? lastSubmission.preBestAsk : lastSubmission.preBestBid;
          const op = isBuy ? '>=' : '<=';
          return {
            incomingLabel: `Incoming ${ord.side} price`,
            incomingPrice: ord.price,
            oppLabel: isBuy ? 'Best SELL price' : 'Best BUY price',
            oppPrice: preOpp,
            condition: preOpp !== null ? `${ord.price} ${op} ${preOpp}` : `No resting ${isBuy ? 'SELL' : 'BUY'} orders`,
            action: `Order rests in the ${ord.side} book.`,
          };
        })()
      : null;

  return (
    <div className="space-y-6 animate-subtle-in">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-100">Place Orders</h1>
        <p className="mt-1 text-sm text-slate-400">
          Submit integer-tick limit orders to the Price-Time Priority matching engine and inspect execution results immediately.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Order Ticket */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-[#0e1420] border border-[#1e293b] rounded-lg p-5 space-y-5"
        >
          <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-400 pb-3 border-b border-[#161f30]">
            <span>
              Best Bid:{' '}
              <strong className="text-[#22c55e] font-semibold">
                {snapshot.bestBid ?? '—'}
              </strong>
            </span>
            <span>
              Best Ask:{' '}
              <strong className="text-[#ef4444] font-semibold">
                {snapshot.bestAsk ?? '—'}
              </strong>
            </span>
            <span>
              Spread:{' '}
              <strong className="text-slate-200 font-semibold">
                {snapshot.spread ?? '—'}
              </strong>
            </span>
          </div>

          {/* Segmented BUY / SELL control */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#080c14] border border-[#1e293b] rounded-md">
            <button
              type="button"
              onClick={() => handleSideChange('BUY')}
              className={`py-2.5 text-sm font-semibold rounded transition-colors ${
                side === 'BUY'
                  ? 'bg-[#22c55e] text-[#05120a]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              BUY
            </button>
            <button
              type="button"
              onClick={() => handleSideChange('SELL')}
              className={`py-2.5 text-sm font-semibold rounded transition-colors ${
                side === 'SELL'
                  ? 'bg-[#ef4444] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              SELL
            </button>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="order-id" className="block text-xs font-medium text-slate-300">
              Unique Order ID
            </label>
            <div className="flex gap-2">
              <input
                id="order-id"
                type="text"
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
                placeholder="e.g. B-1024"
                maxLength={48}
                className="flex-1 bg-[#080c14] border border-[#1e293b] rounded-md px-3 py-2 text-sm font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-[#38bdf8]"
              />
              <button
                type="button"
                onClick={() => setOrderId(generateId(side))}
                title="Generate new order ID"
                className="px-3 py-2 bg-[#141c2c] border border-[#1e293b] rounded-md text-slate-300 hover:text-slate-100 hover:border-[#334155] transition-colors"
              >
                <Shuffle className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="limit-price" className="block text-xs font-medium text-slate-300">
                Limit Price (integer ticks)
              </label>
              <input
                id="limit-price"
                type="text"
                inputMode="numeric"
                value={priceStr}
                onChange={(e) => setPriceStr(e.target.value)}
                placeholder="1000"
                className="w-full bg-[#080c14] border border-[#1e293b] rounded-md px-3 py-2 text-sm font-mono tabular-nums text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-[#38bdf8]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="order-qty" className="block text-xs font-medium text-slate-300">
                Quantity (integer)
              </label>
              <input
                id="order-qty"
                type="text"
                inputMode="numeric"
                value={qtyStr}
                onChange={(e) => setQtyStr(e.target.value)}
                placeholder="25"
                className="w-full bg-[#080c14] border border-[#1e293b] rounded-md px-3 py-2 text-sm font-mono tabular-nums text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-[#38bdf8]"
              />
            </div>
          </div>

          {/* Quick price presets */}
          <div className="flex flex-wrap gap-2 text-xs">
            {snapshot.bestBid !== null && (
              <button
                type="button"
                onClick={() => setPriceStr(String(snapshot.bestBid))}
                className="px-2.5 py-1 rounded bg-[#141c2c] border border-[#1e293b] text-slate-300 hover:border-[#22c55e]/60 font-mono tabular-nums"
              >
                Bid {snapshot.bestBid}
              </button>
            )}
            {snapshot.bestAsk !== null && (
              <button
                type="button"
                onClick={() => setPriceStr(String(snapshot.bestAsk))}
                className="px-2.5 py-1 rounded bg-[#141c2c] border border-[#1e293b] text-slate-300 hover:border-[#ef4444]/60 font-mono tabular-nums"
              >
                Ask {snapshot.bestAsk}
              </button>
            )}
            {snapshot.bestAsk !== null && (
              <button
                type="button"
                onClick={() => setPriceStr(String((snapshot.bestAsk ?? 0) + 5))}
                className="px-2.5 py-1 rounded bg-[#141c2c] border border-[#1e293b] text-slate-300 hover:border-[#38bdf8]/60 font-mono tabular-nums"
              >
                Sweep Ask+5
              </button>
            )}
          </div>

          {/* Matching condition guide */}
          <div className="bg-[#080c14] border border-[#161f30] rounded-md px-3.5 py-3 text-xs space-y-1.5">
            <div className="font-medium text-slate-300">Matching Conditions</div>
            <div className="font-mono text-[11px] text-slate-400">
              BUY executes when incoming buy price &gt;= best ask.
            </div>
            <div className="font-mono text-[11px] text-slate-400">
              SELL executes when incoming sell price &lt;= best bid.
            </div>
            {parsedPrice !== null && (
              <div className="pt-1.5 border-t border-[#161f30] font-mono tabular-nums text-[11px] flex items-center justify-between gap-2">
                <span className="text-slate-400">
                  Preview: {parsedPrice} {operator} {oppBest ?? 'None'} ({oppLabel})
                </span>
                <span className={previewMatches ? 'text-[#22c55e] font-semibold' : 'text-amber-400 font-semibold'}>
                  {oppBest === null ? 'RESTS' : previewMatches ? 'WILL MATCH' : 'RESTS'}
                </span>
              </div>
            )}
          </div>

          {formError && (
            <div className="flex items-start gap-2.5 text-xs text-[#fca5a5] bg-[#ef4444]/10 border border-[#ef4444]/30 rounded-md px-3 py-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#ef4444]" />
              <span>{formError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className={`w-full py-2.5 rounded-md text-sm font-semibold transition-colors disabled:opacity-50 ${
              side === 'BUY'
                ? 'bg-[#22c55e] text-[#05120a] hover:bg-[#16a34a]'
                : 'bg-[#ef4444] text-white hover:bg-[#dc2626]'
            }`}
          >
            {submitting ? 'Submitting...' : `Submit ${side} Limit Order`}
          </button>
        </form>

        {/* Market context + Execution result + Active orders */}
        <div className="lg:col-span-7 space-y-6">
          {/* Current Best Bid & Best Ask displayed next to the form */}
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-[#0e1420] border border-[#1e293b] rounded-lg px-4 py-3">
              <div className="text-xs text-slate-400">Best Bid (BUY)</div>
              <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#22c55e]">
                {snapshot.bestBid !== null ? snapshot.bestBid.toLocaleString() : '—'}
              </div>
            </div>
            <div className="bg-[#0e1420] border border-[#1e293b] rounded-lg px-4 py-3">
              <div className="text-xs text-slate-400">Best Ask (SELL)</div>
              <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#ef4444]">
                {snapshot.bestAsk !== null ? snapshot.bestAsk.toLocaleString() : '—'}
              </div>
            </div>
            <div className="bg-[#0e1420] border border-[#1e293b] rounded-lg px-4 py-3">
              <div className="text-xs text-slate-400">Spread</div>
              <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#38bdf8]">
                {snapshot.spread !== null ? snapshot.spread.toLocaleString() : '—'}
              </div>
            </div>
          </div>

          <section className="bg-[#0e1420] border border-[#1e293b] rounded-lg p-5">
            <h2 className="text-base font-semibold text-slate-100 mb-3">Execution Result</h2>
            {!lastResult ? (
              <div className="text-sm text-slate-500 py-6 border border-dashed border-[#1e293b] rounded-md text-center">
                Submit an order to inspect execution outcome, matching comparison, trade details, and remaining quantity.
              </div>
            ) : (
              <div className="space-y-4">
                {/* Explicit status message */}
                {outcomeKind === 'FULL' && (
                  <div className="flex items-start gap-2.5 px-3.5 py-3 rounded-md bg-[#22c55e]/12 border border-[#22c55e]/40 text-sm font-medium text-[#4ade80]">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#22c55e]" />
                    <span>Order fully executed successfully.</span>
                  </div>
                )}
                {outcomeKind === 'PARTIAL' && (
                  <div className="flex items-start gap-2.5 px-3.5 py-3 rounded-md bg-amber-500/10 border border-amber-400/35 text-sm font-medium text-amber-300">
                    <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                    <span>Order partially filled. Remaining quantity has been added to the order book.</span>
                  </div>
                )}
                {outcomeKind === 'RESTING' && (
                  <div className="flex items-start gap-2.5 px-3.5 py-3 rounded-md bg-[#38bdf8]/10 border border-[#38bdf8]/35 text-sm font-medium text-sky-300">
                    <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#38bdf8]" />
                    <span>No compatible opposite-side order found. Your order has been added to the resting order book.</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#161f30] text-xs">
                  <span className="font-mono text-sm font-semibold text-slate-100">
                    {lastResult.order.orderId}
                  </span>
                  <span className="text-slate-400 font-mono tabular-nums">
                    {lastResult.order.side} · Limit {lastResult.order.price} · Orig Qty {lastResult.order.quantity} · Status {lastResult.order.status}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums">
                  <div className="bg-[#080c14] border border-[#161f30] rounded p-3">
                    <div className="text-xs font-sans text-slate-400">Filled Qty</div>
                    <div className="mt-1 text-lg font-semibold text-[#22c55e]">{lastResult.filledQty}</div>
                  </div>
                  <div className="bg-[#080c14] border border-[#161f30] rounded p-3">
                    <div className="text-xs font-sans text-slate-400">Remaining Qty</div>
                    <div className="mt-1 text-lg font-semibold text-slate-100">{lastResult.remainingQty}</div>
                  </div>
                  <div className="bg-[#080c14] border border-[#161f30] rounded p-3">
                    <div className="text-xs font-sans text-slate-400">Engine Ops</div>
                    <div className="mt-1 text-lg font-semibold text-[#38bdf8]">{lastResult.operationsPerformed}</div>
                  </div>
                  <div className="bg-[#080c14] border border-[#161f30] rounded p-3">
                    <div className="text-xs font-sans text-slate-400">AVL Rotations</div>
                    <div className="mt-1 text-lg font-semibold text-slate-200">{lastResult.rotations}</div>
                  </div>
                </div>

                {/* Comparison explanation when order does not match */}
                {failedComparison && (
                  <div className="bg-[#080c14] border border-[#161f30] rounded-md p-3.5 text-xs font-mono tabular-nums space-y-1">
                    <div className="text-slate-300 font-sans font-medium mb-1.5">
                      Why this order did not execute
                    </div>
                    <div className="text-slate-400">
                      {failedComparison.incomingLabel}:{' '}
                      <span className="text-slate-100">{failedComparison.incomingPrice}</span>
                    </div>
                    <div className="text-slate-400">
                      {failedComparison.oppLabel}:{' '}
                      <span className="text-slate-100">
                        {failedComparison.oppPrice !== null ? failedComparison.oppPrice : 'None available'}
                      </span>
                    </div>
                    <div className="text-slate-400">
                      Condition: <span className="text-slate-100">{failedComparison.condition}</span>
                    </div>
                    <div className="text-slate-400">
                      Result: <span className="text-[#ef4444] font-semibold">FALSE</span>
                    </div>
                    <div className="text-slate-400">
                      Action: <span className="text-slate-200 font-sans">{failedComparison.action}</span>
                    </div>
                  </div>
                )}

                {/* Actual executed trade details */}
                {tradeRows.length > 0 && (
                  <div className="overflow-x-auto border border-[#161f30] rounded-md">
                    <table className="w-full text-xs font-mono tabular-nums">
                      <thead>
                        <tr className="bg-[#080c14] text-slate-400 border-b border-[#161f30]">
                          <th className="text-left px-3 py-2 font-medium">Trade ID</th>
                          <th className="text-left px-3 py-2 font-medium">Incoming ID</th>
                          <th className="text-left px-3 py-2 font-medium">Counterparty ID</th>
                          <th className="text-right px-3 py-2 font-medium">Execution Price</th>
                          <th className="text-right px-3 py-2 font-medium">Executed Qty</th>
                          <th className="text-right px-3 py-2 font-medium">Remaining Qty</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#161f30]">
                        {tradeRows.map(({ trade: t, remainingAfter }) => (
                          <tr key={t.tradeId}>
                            <td className="px-3 py-2 text-slate-300">{t.tradeId}</td>
                            <td className="px-3 py-2 text-slate-100">{lastResult.order.orderId}</td>
                            <td className="px-3 py-2 text-slate-200">{t.restingOrderId}</td>
                            <td className="px-3 py-2 text-right text-[#22c55e]">{t.price}</td>
                            <td className="px-3 py-2 text-right text-slate-100">{t.quantity}</td>
                            <td className="px-3 py-2 text-right text-slate-300">{remainingAfter}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </section>

          <section className="bg-[#0e1420] border border-[#1e293b] rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#1e293b] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">Active Resting Orders</h2>
              <span className="text-xs font-mono text-slate-500">{activeResting.length} resting</span>
            </div>
            <div className="max-h-64 overflow-y-auto overflow-x-auto">
              <table className="w-full text-xs font-mono tabular-nums">
                <thead>
                  <tr className="bg-[#0b101b] text-slate-400 border-b border-[#161f30]">
                    <th className="text-left px-4 py-2 font-medium">Order ID</th>
                    <th className="text-left px-3 py-2 font-medium">Side</th>
                    <th className="text-right px-3 py-2 font-medium">Price</th>
                    <th className="text-right px-3 py-2 font-medium">Remaining</th>
                    <th className="text-right px-4 py-2 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#161f30]">
                  {activeResting.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center font-sans text-slate-500">
                        No active resting orders.
                      </td>
                    </tr>
                  ) : (
                    activeResting.slice(0, 20).map((o) => (
                      <tr key={o.orderId} className="hover:bg-[#141c2c]/60">
                        <td className="px-4 py-2 text-slate-200">{o.orderId}</td>
                        <td className={`px-3 py-2 ${o.side === 'BUY' ? 'text-[#22c55e]' : 'text-[#ef4444]'}`}>
                          {o.side}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-100">{o.price}</td>
                        <td className="px-3 py-2 text-right text-slate-300">
                          {o.remainingQty}/{o.quantity}
                        </td>
                        <td className="px-4 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => onCancelOrder(o.orderId)}
                            className="text-xs font-sans font-medium text-[#ef4444] hover:text-red-300"
                          >
                            Cancel
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
