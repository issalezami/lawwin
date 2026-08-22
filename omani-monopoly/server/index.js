// خادم «مِلْك عُمان»: يقدّم الملفات الثابتة ويدير غرف اللعب عبر WebSocket.
// الخادم هو المرجع الوحيد لحالة اللعبة — لا يُوثق بأي إجراء قادم من المتصفح.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { applyAction } from '../shared/engine.js';
import {
  rooms, createRoom, addSeat, removeSeat, startGame, snapshot,
  markConnected, markDisconnected, stepBots, sweepIdleRooms, BOT_TICK_MS,
} from './rooms.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT) || 8080;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

/* ─────────────────────────── الملفات الثابتة ─────────────────────────── */

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/' || rel === '') rel = '/index.html';

  // shared/ يُقدَّم كما هو ليستورده المتصفح مباشرة، وما عداه من public/
  const base = rel.startsWith('/shared/') ? ROOT : path.join(ROOT, 'public');
  const file = path.join(base, rel.startsWith('/shared/') ? rel : rel);
  const resolved = path.resolve(file);

  if (!resolved.startsWith(path.join(ROOT, 'public')) && !resolved.startsWith(path.join(ROOT, 'shared'))) {
    res.writeHead(403).end('forbidden');
    return;
  }
  fs.readFile(resolved, (err, data) => {
    if (err) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('غير موجود');
      return;
    }
    res.writeHead(200, {
      'content-type': MIME[path.extname(resolved)] || 'application/octet-stream',
      'cache-control': 'no-cache',
    }).end(data);
  });
});

/* ──────────────────────────────── WebSocket ──────────────────────────────── */

const wss = new WebSocketServer({ server, path: '/ws' });

const send = (ws, msg) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const fail = (ws, message) => send(ws, { t: 'error', message });

function broadcast(room, events = []) {
  for (const seat of room.seats) {
    if (!seat.socket) continue;
    send(seat.socket, { t: 'sync', ...snapshot(room, seat.id), events });
  }
}

/** يشغّل البوتات (واللاعبين المنقطعين) خطوة كل فترة حتى يعود الدور لإنسان متصل */
function scheduleBots(room) {
  if (room.botTimer) return;
  room.botTimer = setTimeout(() => {
    room.botTimer = null;
    if (!rooms.has(room.id)) return;
    const step = stepBots(room);
    if (step) {
      broadcast(room, step.events);
      scheduleBots(room);
    }
  }, BOT_TICK_MS);
}

wss.on('connection', ws => {
  ws.meta = { roomId: null, seatId: null };

  ws.on('message', raw => {
    let msg;
    try { msg = JSON.parse(raw.toString().slice(0, 20000)); } catch { return fail(ws, 'رسالة غير صالحة'); }

    try {
      switch (msg.t) {
        case 'create': {
          const { room, seat } = createRoom(msg.name, msg.options);
          markConnected(room, seat, ws);
          ws.meta = { roomId: room.id, seatId: seat.id };
          send(ws, { t: 'joined', roomId: room.id, seatId: seat.id, secret: seat.secret });
          broadcast(room);
          break;
        }

        case 'join': {
          const room = rooms.get(String(msg.roomId || '').toUpperCase());
          if (!room) return fail(ws, 'لا توجد غرفة بهذا الرمز');
          const seat = addSeat(room, { name: msg.name });
          markConnected(room, seat, ws);
          ws.meta = { roomId: room.id, seatId: seat.id };
          send(ws, { t: 'joined', roomId: room.id, seatId: seat.id, secret: seat.secret });
          broadcast(room);
          break;
        }

        case 'rejoin': {
          const room = rooms.get(String(msg.roomId || '').toUpperCase());
          if (!room) return fail(ws, 'لا توجد غرفة بهذا الرمز');
          const seat = room.seats.find(s => s.id === msg.seatId && s.secret === msg.secret);
          if (!seat) return fail(ws, 'تعذّرت استعادة الجلسة');
          if (seat.socket && seat.socket !== ws) try { seat.socket.close(); } catch {}
          markConnected(room, seat, ws);
          ws.meta = { roomId: room.id, seatId: seat.id };
          send(ws, { t: 'joined', roomId: room.id, seatId: seat.id, secret: seat.secret });
          broadcast(room);
          break;
        }

        case 'addBot': {
          const room = rooms.get(ws.meta.roomId);
          if (!room) return fail(ws, 'لست في غرفة');
          if (room.hostId !== ws.meta.seatId) return fail(ws, 'المضيف فقط يضيف اللاعبين الآليين');
          addSeat(room, { name: msg.name, isBot: true, botLevel: msg.level || 'normal' });
          broadcast(room);
          break;
        }

        case 'kick': {
          const room = rooms.get(ws.meta.roomId);
          if (!room) return fail(ws, 'لست في غرفة');
          if (room.hostId !== ws.meta.seatId) return fail(ws, 'المضيف فقط');
          if (room.state) return fail(ws, 'بدأت اللعبة');
          const target = room.seats.find(s => s.id === msg.seatId);
          if (target && target.id !== room.hostId) {
            if (target.socket) send(target.socket, { t: 'kicked' });
            removeSeat(room, target.id);
          }
          broadcast(room);
          break;
        }

        case 'options': {
          const room = rooms.get(ws.meta.roomId);
          if (!room || room.hostId !== ws.meta.seatId) return fail(ws, 'المضيف فقط');
          if (room.state) return fail(ws, 'بدأت اللعبة');
          room.options.maxTurns = Number(msg.maxTurns) || 0;
          broadcast(room);
          break;
        }

        case 'start': {
          const room = rooms.get(ws.meta.roomId);
          if (!room) return fail(ws, 'لست في غرفة');
          if (room.hostId !== ws.meta.seatId) return fail(ws, 'المضيف فقط يبدأ اللعبة');
          startGame(room);
          broadcast(room, [{ type: 'gameStart' }]);
          scheduleBots(room);
          break;
        }

        case 'action': {
          const room = rooms.get(ws.meta.roomId);
          if (!room || !room.state) return fail(ws, 'لا توجد لعبة جارية');
          const seat = room.seats.find(s => s.id === ws.meta.seatId);
          if (!seat) return fail(ws, 'لست لاعبًا في هذه الغرفة');
          const res = applyAction(room.state, seat.id, msg.action || {});
          if (res.error) return fail(ws, res.error);
          room.state = res.state;
          room.touchedAt = Date.now();
          broadcast(room, res.events);
          scheduleBots(room);
          break;
        }

        case 'chat': {
          const room = rooms.get(ws.meta.roomId);
          if (!room) return;
          const seat = room.seats.find(s => s.id === ws.meta.seatId);
          const text = String(msg.text || '').slice(0, 200).trim();
          if (!seat || !text) return;
          for (const s of room.seats) send(s.socket, { t: 'chat', from: seat.name, text });
          break;
        }

        case 'ping':
          send(ws, { t: 'pong' });
          break;

        default:
          fail(ws, 'أمر غير معروف');
      }
    } catch (e) {
      fail(ws, e.message || 'خطأ غير متوقع');
    }
  });

  ws.on('close', () => {
    const room = rooms.get(ws.meta.roomId);
    if (!room) return;
    const seat = room.seats.find(s => s.id === ws.meta.seatId);
    if (!seat) return;
    if (!room.state) {
      // لم تبدأ اللعبة بعد: أخلِ المقعد
      removeSeat(room, seat.id);
      if (room.seats.every(s => s.isBot)) rooms.delete(room.id);
      else broadcast(room);
      return;
    }
    markDisconnected(room, seat, () => {
      if (rooms.has(room.id)) { broadcast(room); scheduleBots(room); }
    });
  });
});

setInterval(sweepIdleRooms, 60 * 1000).unref?.();

server.listen(PORT, () => {
  console.log(`مِلْك عُمان يعمل على http://localhost:${PORT}`);
});

export { server, wss };
