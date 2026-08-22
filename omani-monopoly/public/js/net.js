// جلسة أونلاين: عميل WebSocket يتكلم مع الخادم المرجعي.
// الحالة تأتي كاملة من الخادم؛ العميل لا يحسب شيئًا من قواعد اللعبة.

const RETRY_MS = [800, 1600, 3200, 6000, 6000];

export function createNetSession({ onSync, onRoom, onError, onChat, onKicked, onStatus }) {
  let ws = null;
  let tries = 0;
  let closed = false;
  let ident = restore();
  let room = null;
  let state = null;
  let queue = [];

  function restore() {
    try { return JSON.parse(sessionStorage.getItem('mo.ident') || 'null'); } catch { return null; }
  }
  function remember(v) {
    ident = v;
    try { sessionStorage.setItem('mo.ident', JSON.stringify(v)); } catch { /* تجاهل */ }
  }

  function connect() {
    if (closed) return;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(`${proto}//${location.host}/ws`);
    onStatus?.('connecting');

    ws.addEventListener('open', () => {
      tries = 0;
      onStatus?.('online');
      if (ident) send({ t: 'rejoin', ...ident });
      for (const m of queue.splice(0)) send(m);
    });

    ws.addEventListener('message', ev => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      switch (msg.t) {
        case 'joined':
          remember({ roomId: msg.roomId, seatId: msg.seatId, secret: msg.secret });
          break;
        case 'sync':
          room = msg.room;
          state = msg.state;
          onRoom?.(msg.room, msg.you);
          if (msg.state) onSync(msg.state, msg.events || [], { you: msg.you });
          break;
        case 'chat':
          onChat?.(msg.from, msg.text);
          break;
        case 'kicked':
          remember(null);
          onKicked?.();
          break;
        case 'error':
          onError?.(msg.message);
          break;
      }
    });

    ws.addEventListener('close', () => {
      if (closed) return;
      onStatus?.('offline');
      const wait = RETRY_MS[Math.min(tries++, RETRY_MS.length - 1)];
      setTimeout(connect, wait);
    });
    ws.addEventListener('error', () => { try { ws.close(); } catch {} });
  }

  function send(msg) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
    else queue.push(msg);
  }

  connect();

  return {
    kind: 'net',
    get state() { return state; },
    get room() { return room; },
    get seatId() { return ident?.seatId || null; },
    get controlled() { return new Set(ident?.seatId ? [ident.seatId] : []); },
    create: (name, options) => send({ t: 'create', name, options }),
    join: (roomId, name) => send({ t: 'join', roomId: String(roomId || '').toUpperCase(), name }),
    addBot: level => send({ t: 'addBot', level }),
    kick: seatId => send({ t: 'kick', seatId }),
    setOptions: maxTurns => send({ t: 'options', maxTurns }),
    start: () => send({ t: 'start' }),
    act: (pid, action) => send({ t: 'action', action }),
    chat: text => send({ t: 'chat', text }),
    forget: () => remember(null),
    stop() { closed = true; remember(null); try { ws?.close(); } catch {} },
  };
}
