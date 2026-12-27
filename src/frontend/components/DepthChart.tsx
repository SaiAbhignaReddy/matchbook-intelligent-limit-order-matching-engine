import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { PriceLevelSummary } from '../../engine/models/types';

interface DepthChartProps {
  bids: PriceLevelSummary[];
  asks: PriceLevelSummary[];
  height?: number;
}

export function DepthChart({ bids, asks, height = 220 }: DepthChartProps) {
  const data = useMemo(() => {
    const bidPoints: Array<{ price: number; bidCum: number | null; askCum: number | null }> = [];
    let runningBid = 0;
    // bids arrive highest->lowest; cumulative builds from best bid outward
    for (const lvl of bids) {
      runningBid += lvl.totalQty;
      bidPoints.push({ price: lvl.price, bidCum: runningBid, askCum: null });
    }
    bidPoints.reverse();

    const askPoints: Array<{ price: number; bidCum: number | null; askCum: number | null }> = [];
    let runningAsk = 0;
    for (const lvl of asks) {
      runningAsk += lvl.totalQty;
      askPoints.push({ price: lvl.price, bidCum: null, askCum: runningAsk });
    }

    return [...bidPoints, ...askPoints];
  }, [bids, asks]);

  if (data.length === 0) {
    return (
      <div
        className="flex items-center justify-center text-xs text-slate-500 border border-dashed border-[#1e293b] rounded-md"
        style={{ height }}
      >
        Submit BUY or SELL limit orders to visualize cumulative market depth.
      </div>
    );
  }

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="bidDepthFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#22c55e" stopOpacity={0.32} />
              <stop offset="95%" stopColor="#22c55e" stopOpacity={0.02} />
            </linearGradient>
            <linearGradient id="askDepthFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#ef4444" stopOpacity={0.32} />
              <stop offset="95%" stopColor="#ef4444" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#161f30" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="price"
            stroke="#64748b"
            tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
            tickLine={false}
            axisLine={{ stroke: '#1e293b' }}
          />
          <YAxis
            stroke="#64748b"
            tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
            tickLine={false}
            axisLine={false}
            width={44}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#0e1420',
              borderColor: '#1e293b',
              borderRadius: '6px',
              fontSize: '12px',
              fontFamily: 'JetBrains Mono',
              color: '#e2e8f0',
            }}
            labelFormatter={(label) => `Price Tick ${label}`}
          />
          <Area
            type="stepAfter"
            dataKey="bidCum"
            name="Cumulative Bid"
            stroke="#22c55e"
            strokeWidth={2}
            fill="url(#bidDepthFill)"
            connectNulls={false}
            isAnimationActive={false}
          />
          <Area
            type="stepAfter"
            dataKey="askCum"
            name="Cumulative Ask"
            stroke="#ef4444"
            strokeWidth={2}
            fill="url(#askDepthFill)"
            connectNulls={false}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
