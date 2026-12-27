
import { useState } from 'react';
import { Menu, AlertCircle } from 'lucide-react';
import { useMatchBook } from './frontend/hooks/useMatchBook';
import { PageId, Sidebar } from './frontend/components/Sidebar';
import { DashboardPage } from './frontend/pages/DashboardPage';
import { PlaceOrderPage } from './frontend/pages/PlaceOrderPage';
import { OrderBookPage } from './frontend/pages/OrderBookPage';
import { VisualizerPage } from './frontend/pages/VisualizerPage';
import { DsaLabPage } from './frontend/pages/DsaLabPage';
import ComparisonPage from './frontend/pages/ComparisonPage';
import { BenchmarkPage } from './frontend/pages/BenchmarkPage';
import { HistoryPage } from './frontend/pages/HistoryPage';

export default function App() {
  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);

  const {
    snapshot,
    benchmarkJob,
    loading,
    error,
    wsStatus,
    placeOrder,
    cancelOrder,
    resetBook,
    loadSampleBook,
    runScenario,
  } = useMatchBook();

  const flashNotice = (kind: 'info' | 'error', text: string) => {
    setNotice({ kind, text });
    window.setTimeout(() => {
      setNotice((curr) => (curr?.text === text ? null : curr));
    }, 3500);
  };

  const handleCancelOrder = async (orderId: string) => {
    try {
      await cancelOrder(orderId);
      flashNotice('info', `Cancelled order ${orderId}.`);
    } catch (err) {
      flashNotice('error', err instanceof Error ? err.message : 'Unable to cancel order.');
    }
  };

  const handleSeed = async () => {
    try {
      await loadSampleBook();
      flashNotice('info', 'Loaded sample order book across multiple AVL price levels.');
    } catch (err) {
      flashNotice('error', err instanceof Error ? err.message : 'Failed to load sample book.');
    }
  };

  const handleReset = async () => {
    try {
      await resetBook();
      flashNotice('info', 'Order book cleared.');
    } catch (err) {
      flashNotice('error', err instanceof Error ? err.message : 'Failed to reset order book.');
    }
  };

  return (
    <div className="min-h-screen flex bg-[#080c14] text-slate-200">
      <Sidebar
        activePage={activePage}
        onSelectPage={setActivePage}
        wsStatus={wsStatus}
        onLoadSample={handleSeed}
        onReset={handleReset}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <header className="lg:hidden flex items-center justify-between px-4 h-14 bg-[#0b101b] border-b border-[#1e293b] sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="p-1.5 rounded text-slate-300 hover:bg-[#141c2c]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-base font-semibold tracking-tight text-slate-100">MatchBook</span>
          </div>
          {snapshot && (
            <div className="text-xs font-mono tabular-nums text-slate-400">
              <span className="text-[#22c55e]">{snapshot.bestBid ?? '—'}</span>
              <span className="mx-1.5">/</span>
              <span className="text-[#ef4444]">{snapshot.bestAsk ?? '—'}</span>
            </div>
          )}
        </header>

        <main className="flex-1 p-5 lg:p-8 max-w-[1440px] w-full mx-auto">
          {notice && (
            <div
              className={`mb-5 px-4 py-2.5 rounded-md border text-xs flex items-center justify-between ${
                notice.kind === 'error'
                  ? 'bg-[#ef4444]/10 border-[#ef4444]/30 text-[#fca5a5]'
                  : 'bg-[#0e1420] border-[#26344d] text-slate-200'
              }`}
            >
              <span>{notice.text}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="text-slate-400 hover:text-slate-100 ml-4"
              >
                Dismiss
              </button>
            </div>
          )}

          {loading ? (
            <div className="space-y-4">
              <div className="h-8 w-56 bg-[#0e1420] rounded animate-pulse" />
              <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div key={idx} className="h-24 bg-[#0e1420] border border-[#1e293b] rounded-lg animate-pulse" />
                ))}
              </div>
              <div className="h-72 bg-[#0e1420] border border-[#1e293b] rounded-lg animate-pulse" />
            </div>
          ) : error || !snapshot ? (
            <div className="bg-[#0e1420] border border-[#ef4444]/30 rounded-lg p-6 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-[#ef4444] shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-semibold text-slate-100">Unable to connect to MatchBook engine</h2>
                <p className="mt-1 text-xs text-slate-400">{error ?? 'No snapshot received.'}</p>
              </div>
            </div>
          ) : (
            <>
              {activePage === 'dashboard' && (
                <DashboardPage snapshot={snapshot} onNavigate={setActivePage} />
              )}
              {activePage === 'place' && (
                <PlaceOrderPage
                  snapshot={snapshot}
                  onPlaceOrder={placeOrder}
                  onCancelOrder={handleCancelOrder}
                />
              )}
              {activePage === 'book' && (
                <OrderBookPage snapshot={snapshot} onCancelOrder={handleCancelOrder} />
              )}
              {activePage === 'visualizer' && (
                <VisualizerPage snapshot={snapshot} onRunScenario={runScenario} />
              )}
              {activePage === 'lab' && (
                <DsaLabPage
                  liveSnapshot={snapshot}
                  onPlaceLiveOrder={placeOrder}
                  onCancelLiveOrder={handleCancelOrder}
                  onRunScenario={runScenario}
                />
              )}
              {activePage === 'compare' && <ComparisonPage />}
              {activePage === 'benchmark' && <BenchmarkPage liveJob={benchmarkJob} />}
              {activePage === 'history' && (
                <HistoryPage snapshot={snapshot} onCancelOrder={handleCancelOrder} />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
