import {
  LayoutDashboard,
  PlusCircle,
  BookOpen,
  GitBranch,
  Scale,
  Gauge,
  History,
  FlaskConical,
  RotateCcw,
  Database,
  X,
} from 'lucide-react';
import { ConnectionStatus } from '../hooks/useMatchBook';

export type PageId =
  | 'dashboard'
  | 'place'
  | 'book'
  | 'visualizer'
  | 'lab'
  | 'compare'
  | 'benchmark'
  | 'history';

export const NAV_ITEMS: Array<{ id: PageId; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Trading Dashboard', icon: LayoutDashboard },
  { id: 'place', label: 'Place Orders', icon: PlusCircle },
  { id: 'book', label: 'Order Book', icon: BookOpen },
  { id: 'visualizer', label: 'Algorithm Visualizer', icon: GitBranch },
  { id: 'lab', label: 'DSA Concepts Lab', icon: FlaskConical },
  { id: 'compare', label: 'Algorithm Comparison', icon: Scale },
  { id: 'benchmark', label: 'Benchmark Dashboard', icon: Gauge },
  { id: 'history', label: 'Order & Trade History', icon: History },
];

interface SidebarProps {
  activePage: PageId;
  onSelectPage: (page: PageId) => void;
  wsStatus: ConnectionStatus;
  onLoadSample: () => void;
  onReset: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activePage,
  onSelectPage,
  wsStatus,
  onLoadSample,
  onReset,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const wsLabel =
    wsStatus === 'connected'
      ? 'Live Feed Connected'
      : wsStatus === 'connecting'
        ? 'Connecting Feed'
        : 'Feed Reconnecting';

  const wsColor =
    wsStatus === 'connected'
      ? 'bg-[#22c55e]'
      : wsStatus === 'connecting'
        ? 'bg-amber-400'
        : 'bg-[#ef4444]';

  const content = (
    <div className="flex flex-col h-full bg-[#0b101b] border-r border-[#1e293b] w-64 select-none">
      <div className="flex items-center justify-between px-5 h-16 border-b border-[#1e293b]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-md bg-[#141c2c] border border-[#2a3954] flex items-center justify-center shrink-0">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M2 11H7M2 8H10M2 5H14" stroke="#22c55e" strokeWidth="1.6" strokeLinecap="round" />
              <path d="M9 11H14" stroke="#ef4444" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </div>
          <span className="text-base font-semibold tracking-tight text-slate-100 whitespace-nowrap">
            MatchBook
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 text-slate-400 hover:text-slate-100 rounded-md hover:bg-[#141c2c]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectPage(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#141c2c] text-slate-100 border border-[#26344d]'
                  : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-[#101624]'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#38bdf8]' : 'text-slate-500'}`} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="px-4 py-4 border-t border-[#1e293b] space-y-3">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span className={`w-2 h-2 rounded-full shrink-0 ${wsColor}`} />
          <span className="truncate">{wsLabel}</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onLoadSample}
            className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-md text-xs font-medium bg-[#141c2c] border border-[#1e293b] text-slate-200 hover:border-[#334155] transition-colors whitespace-nowrap"
          >
            <Database className="w-3.5 h-3.5 text-slate-400" />
            <span>Seed Book</span>
          </button>
          <button
            type="button"
            onClick={onReset}
            className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-md text-xs font-medium bg-[#141c2c] border border-[#1e293b] text-slate-300 hover:text-[#ef4444] hover:border-[#ef4444]/40 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0 h-screen sticky top-0">{content}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/65" onClick={onCloseMobile} />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
