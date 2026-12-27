import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';
import compression from 'compression';
import { WebSocketServer, type WebSocket } from 'ws';
import type { ClientMsg, Side } from '@ebt/shared';
import { GameRoom, RoomManager } from './RoomManager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIST = path.resolve(__dirname, '../../client/dist');

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const WS_HEARTBEAT_MS = 25_000;

export function createHealthPayload(roomCount: number, activeTimers = 0) {
  return {
    ok: true,
    rooms: roomCount,
    activeTimers,
    uptimeSec: Math.round(process.uptime()),
    memMB: Math.round((process.memoryUsage().rss / 1048576) * 10) / 10,
  };
}

export function createApp(roomManager: RoomManager) {
  const app = express();
  app.disable('x-powered-by');

  app.use(
    compression({
      filter: (req, res) => {
        const p = req.path.toLowerCase();
        if (/\.(png|jpg|jpeg|webp|gif|mp3|ogg|wav|woff2)$/.test(p)) return false;
        if (p.endsWith('.glb')) return true;
        return compression.filter(req, res);
      },
    })
  );

  const healthHandler = (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(createHealthPayload(roomManager.rooms.size, roomManager.getActiveTimerCount()));
  };
  app.get('/healthz', healthHandler);
  app.get('/health', healthHandler);

  if (fs.existsSync(CLIENT_DIST)) {
    app.use(
      '/assets',
      express.static(path.join(CLIENT_DIST, 'assets'), {
        fallthrough: true,
        setHeaders: (res, filePath) => {
          const normalized = filePath.replace(/\\/g, '/');
          if (/\/assets\/(models|vfx|audio|emotes|ui)\//.test(normalized)) {
            res.setHeader('Cache-Control', 'public, max-age=86400');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );

    app.use(
      express.static(CLIENT_DIST, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );

    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/ws') || req.path.startsWith('/assets/')) {
        res.status(404).end();
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(CLIENT_DIST, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => {
      res.status(200).send('Elemental Beast Tactics server running (client/dist not built yet).');
    });
  }

  return app;
}

interface TrackedSocket extends WebSocket {
  isAlive?: boolean;
  room?: GameRoom;
  side?: Side;
}

export function startServer(port = PORT, host = HOST) {
  const roomManager = new RoomManager();
  const app = createApp(roomManager);
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });

  // WS Heartbeat every 25s to prevent Render Free proxy idle disconnects
  const heartbeat = setInterval(() => {
    for (const rawClient of wss.clients) {
      const ws = rawClient as TrackedSocket;
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, WS_HEARTBEAT_MS);

  wss.on('connection', (rawWs) => {
    const ws = rawWs as TrackedSocket;
    ws.isAlive = true;

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', (data) => {
      let msg: ClientMsg;
      try {
        msg = JSON.parse(String(data)) as ClientMsg;
      } catch {
        return;
      }

      if (msg.type === 'hello') {
        const reqRoomId = msg.roomId?.toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (reqRoomId) {
          let room = roomManager.getRoom(reqRoomId);
          if (room) {
            const existingSide = room.findSideByToken(msg.sessionToken);
            if (existingSide !== null) {
              ws.room = room;
              ws.side = existingSide;
              room.attachClient(ws, existingSide, msg.name, msg.avatarId);
              return;
            }
            // Allow P2 to join an open lobby room (auto-upgrading solo lobby rooms to coop!)
            if (room.session.phase === 'lobby' && (!room.clients[1] || !room.clients[1].ws)) {
              if (room.session.mode !== 'coop') {
                room.session.mode = 'coop';
                room.session.players[1].active = true;
                room.session.players[0].ready = false;
                room.session.players[1].ready = false;
              }
              ws.room = room;
              ws.side = 1;
              room.attachClient(ws, 1, msg.name, msg.avatarId);
              return;
            }
            if (room.session.mode === 'coop' && !room.clients[1]) {
              ws.room = room;
              ws.side = 1;
              room.attachClient(ws, 1, msg.name, msg.avatarId);
              return;
            }
            if (!room.clients[0] || (room.session.phase === 'lobby' && !room.clients[0].ws)) {
              ws.room = room;
              ws.side = 0;
              room.attachClient(ws, 0, msg.name, msg.avatarId);
              return;
            }
            ws.send(JSON.stringify({ type: 'error', message: 'Phòng Co-op đã đủ 2 người chơi!' }));
            return;
          }
          if (msg.create) {
            room = roomManager.createRoom(msg.create, reqRoomId) ?? undefined;
            if (!room) {
              ws.send(JSON.stringify({ type: 'error', message: 'Máy chủ đang đầy (tối đa 20 phòng). Thử lại sau!' }));
              return;
            }
            ws.room = room;
            ws.side = 0;
            room.attachClient(ws, 0, msg.name, msg.avatarId);
            return;
          }
        }

        const mode = msg.create ?? 'solo';
        const room = roomManager.createRoom(mode);
        if (!room) {
          ws.send(JSON.stringify({ type: 'error', message: 'Máy chủ đang đầy (tối đa 20 phòng). Thử lại sau!' }));
          return;
        }
        ws.room = room;
        ws.side = 0;
        room.attachClient(ws, 0, msg.name, msg.avatarId);
        return;
      }

      if (ws.room && ws.side !== undefined) {
        ws.room.handleMessage(ws.side, msg);
      }
    });

    ws.on('close', () => {
      const room = ws.room;
      ws.room = undefined;
      ws.side = undefined;
      ws.removeAllListeners();
      if (room) room.detachSocket(ws);
    });
  });

  server.listen(port, host, () => {
    console.log(`[EBT] Server listening on http://${host}:${port} (healthz: /healthz, ws: /ws)`);
  });

  const shutdown = () => {
    console.log('[EBT] Shutting down gracefully...');
    clearInterval(heartbeat);
    roomManager.disposeAll();
    wss.close();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  return { server, wss, roomManager };
}

const isEntry =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isEntry) {
  startServer();
}
