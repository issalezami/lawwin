// سجل الغرف في الذاكرة: إنشاء، انضمام، إعادة اتصال، وتشغيل اللاعبين الآليين.

import { randomUUID, randomBytes } from 'node:crypto';
import { createGame, applyAction, playerById } from '../shared/engine.js';
import { botAction } from '../shared/ai.js';
import { TOKENS } from '../shared/board.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // بلا حروف ملتبسة
const IDLE_MS = 30 * 60 * 1000;      // تُحذف الغرفة الخاملة بعد نصف ساعة
const DISCONNECT_GRACE_MS = 60 * 1000;
const BOT_DELAY_MS = 480;            // تمهّل ليظهر أنيميشن البوت
const MAX_SEATS = 6;

export const rooms = new Map();

const code = () => Array.from({ length: 6 }, () => CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]).join('');

function freshCode() {
  let c = code();
  while (rooms.has(c)) c = code();
  return c;
}

export function createRoom(hostName, options = {}) {
  const id = freshCode();
  const room = {
    id,
    hostId: null,
    seats: [],                    // { id, name, token, isBot, botLevel, secret, connected, socket }
    state: null,
    options: { maxTurns: Number(options.maxTurns) || 0 },
    createdAt: Date.now(),
    touchedAt: Date.now(),
    botTimer: null,
    graceTimers: new Map(),
  };
  rooms.set(id, room);
  const seat = addSeat(room, { name: hostName, isBot: false });
  room.hostId = seat.id;
  return { room, seat };
}

export function addSeat(room, { name, isBot = false, botLevel = 'normal' }) {
  if (room.seats.length >= MAX_SEATS) throw new Error('الغرفة ممتلئة');
  if (room.state) throw new Error('بدأت اللعبة بالفعل');
  const used = new Set(room.seats.map(s => s.token));
  const token = TOKENS.find(t => !used.has(t.id))?.id || TOKENS[0].id;
  const seat = {
    id: randomUUID(),
    name: (name || '').trim().slice(0, 16) || (isBot ? `بوت ${room.seats.length + 1}` : `لاعب ${room.seats.length + 1}`),
    token,
    isBot,
    botLevel,
    secret: randomBytes(12).toString('hex'),
    connected: isBot,
    socket: null,
  };
  room.seats.push(seat);
  room.touchedAt = Date.now();
  return seat;
}

export function removeSeat(room, seatId) {
  room.seats = room.seats.filter(s => s.id !== seatId);
  if (room.hostId === seatId) room.hostId = room.seats.find(s => !s.isBot)?.id || null;
  room.touchedAt = Date.now();
}

export function startGame(room) {
  if (room.state) throw new Error('اللعبة بدأت');
  if (room.seats.length < 2) throw new Error('يلزم لاعبان على الأقل');
  room.state = createGame({
    seats: room.seats.map(s => ({ id: s.id, name: s.name, token: s.token, isBot: s.isBot, botLevel: s.botLevel })),
    seed: (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0,
    maxTurns: room.options.maxTurns,
  });
  room.touchedAt = Date.now();
  return room.state;
}

/** لقطة الغرفة كما يراها مقعد معيّن (الأسرار لا تُرسل أبدًا) */
export function snapshot(room, seatId) {
  return {
    room: {
      id: room.id,
      hostId: room.hostId,
      options: room.options,
      started: !!room.state,
      seats: room.seats.map(s => ({
        id: s.id, name: s.name, token: s.token, isBot: s.isBot,
        botLevel: s.botLevel, connected: s.connected,
      })),
    },
    you: seatId,
    state: room.state,
  };
}

export function markDisconnected(room, seat, onChange) {
  seat.connected = false;
  seat.socket = null;
  if (room.state) {
    const p = playerById(room.state, seat.id);
    if (p) p.connected = false;
  }
  // مهلة قبل أن يتولّى البوت اللعب نيابة عنه
  const timer = setTimeout(() => {
    room.graceTimers.delete(seat.id);
    if (seat.connected) return;
    onChange?.();
  }, DISCONNECT_GRACE_MS);
  room.graceTimers.set(seat.id, timer);
  onChange?.();
}

export function markConnected(room, seat, socket) {
  seat.connected = true;
  seat.socket = socket;
  const timer = room.graceTimers.get(seat.id);
  if (timer) { clearTimeout(timer); room.graceTimers.delete(seat.id); }
  if (room.state) {
    const p = playerById(room.state, seat.id);
    if (p) p.connected = true;
  }
  room.touchedAt = Date.now();
}

/** هل يلعب الخادم نيابة عن هذا المقعد؟ (بوت، أو لاعب انقطع وانتهت مهلته) */
export function isAutoPlayed(room, seat) {
  if (seat.isBot) return true;
  return !seat.connected && !room.graceTimers.has(seat.id);
}

/**
 * ينفّذ خطوة آلية واحدة إن لزم، ويعيد الأحداث الناتجة.
 * تُستدعى دوريًا من الخادم بعد كل إجراء.
 */
export function stepBots(room) {
  const state = room.state;
  if (!state || state.phase === 'ended') return null;
  for (const seat of room.seats) {
    if (!isAutoPlayed(room, seat)) continue;
    const action = botAction(state, seat.id);
    if (!action) continue;
    const res = applyAction(state, seat.id, action);
    if (res.error) continue;          // لا تُوقف اللعبة بسبب قرار غير صالح
    room.state = res.state;
    room.touchedAt = Date.now();
    return { seatId: seat.id, action, events: res.events };
  }
  return null;
}

export const BOT_TICK_MS = BOT_DELAY_MS;

export function sweepIdleRooms() {
  const now = Date.now();
  for (const [id, room] of rooms) {
    if (now - room.touchedAt > IDLE_MS) {
      for (const t of room.graceTimers.values()) clearTimeout(t);
      if (room.botTimer) clearTimeout(room.botTimer);
      rooms.delete(id);
    }
  }
}

export { MAX_SEATS };
