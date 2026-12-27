import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BenchmarkJobState,
  CancelResult,
  ExecutionResult,
  OrderBookSnapshot,
  OrderRequest,
} from '../../engine/models/types';

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected';

export function useMatchBook() {
  const [snapshot, setSnapshot] = useState<OrderBookSnapshot | null>(null);
  const [benchmarkJob, setBenchmarkJob] = useState<BenchmarkJobState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [wsStatus, setWsStatus] = useState<ConnectionStatus>('connecting');
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<number | null>(null);
  const unmounted = useRef(false);

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch('/api/state');
      if (!res.ok) throw new Error(`Server returned HTTP ${res.status}`);
      const data: OrderBookSnapshot = await res.json();
      if (!unmounted.current) {
        setSnapshot(data);
        setError(null);
      }
    } catch (err) {
      if (!unmounted.current) {
        setError(err instanceof Error ? err.message : 'Unable to reach matching engine server.');
      }
    } finally {
      if (!unmounted.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    unmounted.current = false;
    fetchState();

    const connectWs = () => {
      if (unmounted.current) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      setWsStatus('connecting');

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (unmounted.current) return;
        setWsStatus('connected');
      };

      ws.onmessage = (event) => {
        if (unmounted.current) return;
        try {
          const msg = JSON.parse(event.data);
          if (msg?.type === 'state:snapshot' && msg.payload) {
            setSnapshot(msg.payload as OrderBookSnapshot);
            setError(null);
            setLoading(false);
          } else if (msg?.type === 'benchmark:progress' && msg.payload) {
            setBenchmarkJob(msg.payload as BenchmarkJobState);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (unmounted.current) return;
        setWsStatus('disconnected');
        reconnectTimer.current = window.setTimeout(connectWs, 2500);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connectWs();

    return () => {
      unmounted.current = true;
      if (reconnectTimer.current !== null) {
        window.clearTimeout(reconnectTimer.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [fetchState]);

  const placeOrder = useCallback(async (req: OrderRequest): Promise<ExecutionResult> => {
    const res = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || 'Order submission failed.');
    }
    if (data.snapshot) setSnapshot(data.snapshot);
    return data.result as ExecutionResult;
  }, []);

  const cancelOrder = useCallback(async (orderId: string): Promise<CancelResult> => {
    const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || 'Cancellation failed.');
    }
    if (data.snapshot) setSnapshot(data.snapshot);
    return data.result as CancelResult;
  }, []);

  const resetBook = useCallback(async () => {
    const res = await fetch('/api/engine/reset', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Reset failed.');
    if (data.snapshot) setSnapshot(data.snapshot);
  }, []);

  const loadSampleBook = useCallback(async () => {
    const res = await fetch('/api/engine/seed', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed to load sample book.');
    if (data.snapshot) setSnapshot(data.snapshot);
  }, []);

  const runScenario = useCallback(
    async (scenario: 'LL' | 'RR' | 'LR' | 'RL' | 'FIFO_SWEEP' | 'CANCEL_REMOVE') => {
      const res = await fetch('/api/visualizer/scenario', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to run scenario.');
      if (data.snapshot) setSnapshot(data.snapshot);
      return data.snapshot as OrderBookSnapshot;
    },
    []
  );

  return {
    snapshot,
    benchmarkJob,
    loading,
    error,
    wsStatus,
    refresh: fetchState,
    placeOrder,
    cancelOrder,
    resetBook,
    loadSampleBook,
    runScenario,
  };
}
