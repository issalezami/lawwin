// جلسة محلية: نفس المحرك يعمل داخل المتصفح، والبوتات تلعب بمؤقّت.

import { createGame, applyAction } from '../../shared/engine.js';
import { botAction } from '../../shared/ai.js';

const BOT_DELAY = 430;

export function createLocalSession({ seats, maxTurns = 0, onSync, onError }) {
  let state = createGame({
    seats: seats.map(s => ({ ...s })),
    seed: (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0,
    maxTurns,
  });
  let timer = null;
  let stopped = false;

  const controlled = new Set(seats.filter(s => !s.isBot).map(s => s.id));

  const pump = () => {
    if (stopped || state.phase === 'ended') return;
    for (const p of state.players) {
      if (!p.isBot || p.bankrupt) continue;
      const action = botAction(state, p.id);
      if (!action) continue;
      const res = applyAction(state, p.id, action);
      if (res.error) continue;
      state = res.state;
      onSync(state, res.events, { actor: p.id, action });
      schedule();
      return;
    }
  };

  const schedule = () => {
    clearTimeout(timer);
    if (stopped || state.phase === 'ended') return;
    timer = setTimeout(pump, BOT_DELAY);
  };

  const session = {
    kind: 'local',
    controlled,
    get state() { return state; },
    act(pid, action) {
      if (stopped) return;
      const res = applyAction(state, pid, action);
      if (res.error) { onError?.(res.error); return; }
      state = res.state;
      onSync(state, res.events, { actor: pid, action });
      schedule();
    },
    stop() { stopped = true; clearTimeout(timer); },
  };

  // أول مزامنة بعد إعطاء المستدعي فرصة لتجهيز الواجهة
  queueMicrotask(() => { onSync(state, [{ type: 'gameStart' }], {}); schedule(); });
  return session;
}
