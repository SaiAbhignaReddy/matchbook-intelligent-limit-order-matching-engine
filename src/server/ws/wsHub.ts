import { WebSocketServer, WebSocket } from 'ws';
import type { Server } from 'node:http';
import { BenchmarkJobState, OrderBookSnapshot } from '../../engine/models/types';

export interface WsHub {
  broadcastSnapshot: (snapshot: OrderBookSnapshot) => void;
  broadcastBenchmarkProgress: (state: BenchmarkJobState) => void;
  getClientCount: () => number;
}

export function attachWebSocketHub(
  server: Server,
  getInitialSnapshot: () => OrderBookSnapshot
): WsHub {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (socket) => {
    // Send authoritative initial server state on connect
    try {
      socket.send(
        JSON.stringify({
          type: 'state:snapshot',
          payload: getInitialSnapshot(),
        })
      );
    } catch {
      // Ignore send error on closing socket
    }

    socket.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw));
        if (msg && msg.type === 'state:sync') {
          socket.send(
            JSON.stringify({
              type: 'state:snapshot',
              payload: getInitialSnapshot(),
            })
          );
        }
      } catch {
        // Ignore malformed client frames safely
      }
    });
  });

  const broadcast = (message: { type: string; payload: unknown }) => {
    const encoded = JSON.stringify(message);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(encoded);
      }
    }
  };

  const broadcastSnapshot = (snapshot: OrderBookSnapshot) => {
    broadcast({ type: 'state:snapshot', payload: snapshot });
  };

  const broadcastBenchmarkProgress = (state: BenchmarkJobState) => {
    broadcast({ type: 'benchmark:progress', payload: state });
  };

  return {
    broadcastSnapshot,
    broadcastBenchmarkProgress,
    getClientCount: () => wss.clients.size,
  };
}

