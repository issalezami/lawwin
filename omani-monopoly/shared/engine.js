// محرّك اللعبة — نقي وحتمي: لا DOM ولا شبكة ولا Math.random.
// نفس الملف يعمل في Node (الخادم المرجعي) وفي المتصفح (الوضع المحلي).
//
//   const state = createGame({ seats, seed });
//   const { state: next, events, error } = applyAction(state, playerId, action);

import {
  BOARD, GROUPS, GROUP_MEMBERS, RAIL_INDEXES, UTILITY_INDEXES, OWNABLE,
  RAIL_RENT, UTILITY_MULT, START_CASH, GO_SALARY, JAIL_INDEX,
  JAIL_FINE, MAX_HOUSES, MAX_HOTELS, isOwnable, mortgageValue, unmortgageCost, square,
} from './board.js';
import { CHANCE, CHEST, CARD_BY_ID, DECK_NAME } from './cards.js';
import { rollDie, shuffle } from './rng.js';

const LOG_LIMIT = 80;
const clone = s => (typeof structuredClone === 'function' ? structuredClone(s) : JSON.parse(JSON.stringify(s)));

/* ────────────────────────────── إنشاء اللعبة ────────────────────────────── */

export function createGame({ seats, seed = 12345, maxTurns = 0 }) {
  const state = {
    seed,
    rng: seed >>> 0,
    maxTurns,              // 0 = بلا حد؛ وإلا تنتهي المباراة بالأثرى عند بلوغ الحد
    players: seats.map((s, idx) => ({
      id: s.id,
      name: s.name,
      token: s.token,
      isBot: !!s.isBot,
      botLevel: s.botLevel || 'normal',
      seat: idx,
      cash: START_CASH,
      pos: 0,
      jail: false,
      jailTurns: 0,
      getOut: 0,
      bankrupt: false,
      connected: true,
      lastTradeTurn: -1,   // يمنع البوت من تكرار العرض نفسه في الدور الواحد
    })),
    props: {},
    bank: { houses: MAX_HOUSES, hotels: MAX_HOTELS },
    decks: { chance: [], chest: [] },
    turn: 0,
    phase: 'roll',
    dice: null,
    doubles: 0,
    rollAgain: false,
    pendingBuy: null,      // رقم المربع المعروض للشراء
    auction: null,
    rentMultiplier: 1,     // تضاعف مؤقت بفعل بطاقة
    debts: [],             // [{ pid, amount, to, reason }]
    trades: [],
    lastCard: null,
    log: [],
    winner: null,
    turnCount: 0,
    startedAt: 0,
  };

  for (const i of OWNABLE) state.props[i] = { owner: null, houses: 0, mortgaged: false };
  state.decks.chance = shuffle(state, CHANCE.map(c => c.id));
  state.decks.chest = shuffle(state, CHEST.map(c => c.id));

  log(state, `بدأت اللعبة — الدور على ${state.players[0].name}`);
  return state;
}

/* ──────────────────────────── مساعدات القراءة ──────────────────────────── */

export const playerById = (state, id) => state.players.find(p => p.id === id) || null;
export const currentPlayer = state => state.players[state.turn];
export const activePlayers = state => state.players.filter(p => !p.bankrupt);
export const debtOf = (state, pid) => state.debts.find(d => d.pid === pid) || null;

export function ownsGroup(state, pid, group) {
  return GROUP_MEMBERS[group].every(i => state.props[i].owner === pid);
}

export function countOwned(state, pid, indexes) {
  return indexes.filter(i => state.props[i].owner === pid).length;
}

export function groupHouses(state, group) {
  return GROUP_MEMBERS[group].reduce((n, i) => n + state.props[i].houses, 0);
}

/** إيجار المربع لو حطّ عليه لاعب آخر الآن */
export function rentFor(state, index, diceSum = 0, multiplier = 1) {
  const sq = square(index);
  const st = state.props[index];
  if (!st || !st.owner || st.mortgaged) return 0;

  if (sq.type === 'prop') {
    let rent = st.houses > 0 ? sq.rent[st.houses] : sq.rent[0];
    if (st.houses === 0 && ownsGroup(state, st.owner, sq.group)) rent *= 2;
    return rent * multiplier;
  }
  if (sq.type === 'rail') {
    const n = countOwned(state, st.owner, RAIL_INDEXES);
    return n ? RAIL_RENT[n - 1] * multiplier : 0;
  }
  if (sq.type === 'utility') {
    const n = countOwned(state, st.owner, UTILITY_INDEXES);
    // بطاقة «أقرب مرفق» تفرض ×١٠ مهما كان عدد المرافق
    const mult = multiplier > 1 ? multiplier : UTILITY_MULT[Math.max(0, n - 1)] || 0;
    return diceSum * mult;
  }
  return 0;
}

export function netWorth(state, pid) {
  const p = playerById(state, pid);
  if (!p) return 0;
  let total = p.cash;
  for (const i of OWNABLE) {
    const st = state.props[i];
    if (st.owner !== pid) continue;
    total += st.mortgaged ? mortgageValue(i) : square(i).price;
    if (st.houses) {
      const sq = square(i);
      const houses = st.houses === 5 ? 5 : st.houses;
      total += Math.floor((houses * sq.house) / 2);
    }
  }
  return total;
}

export function canBuildOn(state, pid, index) {
  const sq = square(index);
  if (sq.type !== 'prop') return false;
  const st = state.props[index];
  if (st.owner !== pid || st.mortgaged || st.houses >= 5) return false;
  if (!ownsGroup(state, pid, sq.group)) return false;
  if (GROUP_MEMBERS[sq.group].some(i => state.props[i].mortgaged)) return false;
  // قاعدة البناء المتساوي
  const min = Math.min(...GROUP_MEMBERS[sq.group].map(i => state.props[i].houses));
  if (st.houses > min) return false;
  if (st.houses === 4) return state.bank.hotels > 0;
  return state.bank.houses > 0;
}

export function canSellHouseOn(state, pid, index) {
  const sq = square(index);
  if (sq.type !== 'prop') return false;
  const st = state.props[index];
  if (st.owner !== pid || st.houses === 0) return false;
  const max = Math.max(...GROUP_MEMBERS[sq.group].map(i => state.props[i].houses));
  if (st.houses < max) return false;
  // بيع قلعة يتطلب توفر ٤ بيوت في البنك لإعادتها مكانها
  if (st.houses === 5 && state.bank.houses < 4) return false;
  return true;
}

export function canMortgage(state, pid, index) {
  const st = state.props[index];
  if (!st || st.owner !== pid || st.mortgaged) return false;
  const sq = square(index);
  if (sq.type === 'prop' && groupHouses(state, sq.group) > 0) return false;
  return true;
}

export function canUnmortgage(state, pid, index) {
  const st = state.props[index];
  const p = playerById(state, pid);
  return !!st && st.owner === pid && st.mortgaged && p.cash >= unmortgageCost(index);
}

/* ───────────────────────── أدوات تعديل الحالة ───────────────────────── */

function log(state, text) {
  state.log.push({ n: state.log.length, text });
  if (state.log.length > LOG_LIMIT) state.log.shift();
}

function emit(events, ev) { events.push(ev); }

/** دفع من البنك أو إليه؛ إن لم يكفِ الرصيد يُسجّل دَين */
function charge(state, events, pid, amount, toPid, reason) {
  const p = playerById(state, pid);
  if (amount <= 0) return true;
  if (p.cash >= amount) {
    p.cash -= amount;
    if (toPid) playerById(state, toPid).cash += amount;
    emit(events, { type: 'money', pid, delta: -amount, to: toPid || null, reason });
    return true;
  }
  state.debts.push({ pid, amount, to: toPid || null, reason });
  emit(events, { type: 'debt', pid, amount, to: toPid || null, reason });
  log(state, `${p.name} لا يملك ${amount} ر.ع — عليه تدبير المبلغ أو إعلان الإفلاس`);
  return false;
}

function credit(state, events, pid, amount, reason) {
  if (amount <= 0) return;
  playerById(state, pid).cash += amount;
  emit(events, { type: 'money', pid, delta: amount, to: null, reason });
}

function returnBuildings(state, index) {
  const st = state.props[index];
  if (st.houses === 5) { state.bank.hotels += 1; }
  else { state.bank.houses += st.houses; }
  st.houses = 0;
}

function transferProperty(state, index, toPid) {
  returnBuildings(state, index);
  state.props[index].owner = toPid;
}

/* ─────────────────────────── الحركة والهبوط ─────────────────────────── */

function moveTo(state, events, pid, target, { collectGo = true, direct = false } = {}) {
  const p = playerById(state, pid);
  const from = p.pos;
  const passedGo = !direct && target < from;
  p.pos = target;
  emit(events, { type: 'move', pid, from, to: target, direct });
  if (passedGo && collectGo) {
    credit(state, events, pid, GO_SALARY, 'go');
    log(state, `${p.name} مرّ بالبداية وقبض ${GO_SALARY} ر.ع`);
  }
}

function sendToJail(state, events, pid) {
  const p = playerById(state, pid);
  p.pos = JAIL_INDEX;
  p.jail = true;
  p.jailTurns = 0;
  state.doubles = 0;
  state.rollAgain = false;
  emit(events, { type: 'jail', pid });
  log(state, `${p.name} إلى قلعة الجلالي!`);
}

function findNearest(from, indexes) {
  for (let step = 1; step <= 40; step++) {
    const i = (from + step) % 40;
    if (indexes.includes(i)) return i;
  }
  return indexes[0];
}

/** تنفيذ ما يترتب على الوقوف على مربع */
function resolveLanding(state, events, pid, diceSum, depth = 0) {
  if (depth > 3) return;
  const p = playerById(state, pid);
  const index = p.pos;
  const sq = square(index);
  emit(events, { type: 'land', pid, index });

  if (isOwnable(index)) {
    const st = state.props[index];
    if (!st.owner) {
      state.pendingBuy = index;
      state.phase = 'buy';
      return;
    }
    if (st.owner === pid) { log(state, `${p.name} وقف على ملكه: ${sq.name}`); return; }
    if (st.mortgaged) { log(state, `${sq.name} مرهون — لا إيجار`); return; }
    const owner = playerById(state, st.owner);
    const rent = rentFor(state, index, diceSum, state.rentMultiplier || 1);
    state.rentMultiplier = 1;
    log(state, `${p.name} يدفع إيجار ${sq.name} إلى ${owner.name}: ${rent} ر.ع`);
    emit(events, { type: 'rent', pid, to: owner.id, index, amount: rent });
    charge(state, events, pid, rent, owner.id, 'rent');
    return;
  }

  switch (sq.type) {
    case 'tax':
      log(state, `${p.name} يدفع ${sq.name}: ${sq.amount} ر.ع`);
      charge(state, events, pid, sq.amount, null, 'tax');
      break;
    case 'gotojail':
      sendToJail(state, events, pid);
      break;
    case 'chance':
      drawCard(state, events, pid, 'chance', diceSum, depth);
      break;
    case 'chest':
      drawCard(state, events, pid, 'chest', diceSum, depth);
      break;
    case 'go':
      log(state, `${p.name} على مربع البداية`);
      break;
    case 'parking':
      log(state, `${p.name} يستريح في مخيّم رمال الشرقية`);
      break;
    case 'jail':
      if (!p.jail) log(state, `${p.name} في زيارة لقلعة الجلالي`);
      break;
  }
}

function drawCard(state, events, pid, deck, diceSum, depth) {
  const p = playerById(state, pid);
  const queue = state.decks[deck];
  if (!queue.length) state.decks[deck] = shuffle(state, (deck === 'chance' ? CHANCE : CHEST).map(c => c.id));
  const id = state.decks[deck].shift();
  const card = CARD_BY_ID[id];
  state.lastCard = { deck, id, text: card.text, pid };
  emit(events, { type: 'card', deck, pid, text: card.text, id });
  log(state, `${DECK_NAME[deck]}: ${card.text}`);

  const act = card.act;
  const putBack = () => state.decks[deck].push(id);

  switch (act.kind) {
    case 'money':
      if (act.amount >= 0) credit(state, events, pid, act.amount, 'card');
      else charge(state, events, pid, -act.amount, null, 'card');
      putBack();
      break;
    case 'collectEach': {
      putBack();
      for (const other of state.players) {
        if (other.id === pid || other.bankrupt) continue;
        charge(state, events, other.id, act.amount, pid, 'card');
      }
      break;
    }
    case 'payEach': {
      putBack();
      for (const other of state.players) {
        if (other.id === pid || other.bankrupt) continue;
        charge(state, events, pid, act.amount, other.id, 'card');
      }
      break;
    }
    case 'move':
      putBack();
      moveTo(state, events, pid, act.to, { collectGo: act.collectGo !== false });
      resolveLanding(state, events, pid, diceSum, depth + 1);
      break;
    case 'back': {
      putBack();
      const target = (p.pos - act.steps + 40) % 40;
      p.pos = target;
      emit(events, { type: 'move', pid, from: (target + act.steps) % 40, to: target, direct: true });
      resolveLanding(state, events, pid, diceSum, depth + 1);
      break;
    }
    case 'nearest': {
      putBack();
      const list = act.target === 'rail' ? RAIL_INDEXES : UTILITY_INDEXES;
      const target = findNearest(p.pos, list);
      state.rentMultiplier = act.mult;
      moveTo(state, events, pid, target, { collectGo: true });
      // المرفق يُحتسب على رمية جديدة حسب القواعد
      let sum = diceSum;
      if (act.target === 'utility') {
        const d1 = rollDie(state), d2 = rollDie(state);
        sum = d1 + d2;
        state.dice = [d1, d2];
        emit(events, { type: 'dice', pid, dice: [d1, d2], extra: true });
      }
      resolveLanding(state, events, pid, sum, depth + 1);
      state.rentMultiplier = 1;
      break;
    }
    case 'jail':
      putBack();
      sendToJail(state, events, pid);
      break;
    case 'getOut':
      p.getOut += 1;   // البطاقة تبقى مع اللاعب ولا تعود للرزمة
      emit(events, { type: 'getOutCard', pid });
      break;
    case 'repairs': {
      putBack();
      let houses = 0, hotels = 0;
      for (const i of OWNABLE) {
        const st = state.props[i];
        if (st.owner !== pid) continue;
        if (st.houses === 5) hotels++; else houses += st.houses;
      }
      const bill = houses * act.perHouse + hotels * act.perHotel;
      if (bill > 0) {
        log(state, `فاتورة الصيانة: ${bill} ر.ع`);
        charge(state, events, pid, bill, null, 'card');
      } else log(state, 'لا مبانٍ لديك — لا فاتورة');
      break;
    }
  }
}

/* ───────────────────────────── الإفلاس والفوز ───────────────────────────── */

function bankruptPlayer(state, events, pid, creditorId) {
  const p = playerById(state, pid);
  p.bankrupt = true;
  p.jail = false;
  state.debts = state.debts.filter(d => d.pid !== pid);
  state.trades = state.trades.filter(t => t.from !== pid && t.to !== pid);

  const owned = OWNABLE.filter(i => state.props[i].owner === pid);
  if (creditorId) {
    const creditor = playerById(state, creditorId);
    creditor.cash += p.cash;
    let fee = 0;
    for (const i of owned) {
      transferProperty(state, i, creditorId);
      if (state.props[i].mortgaged) fee += unmortgageCost(i) - mortgageValue(i);
    }
    creditor.getOut += p.getOut;
    if (fee > 0) {
      const pay = Math.min(fee, creditor.cash);
      creditor.cash -= pay;
      log(state, `${creditor.name} دفع ${pay} ر.ع رسوم العقارات المرهونة`);
    }
    log(state, `${p.name} أفلس! انتقلت أملاكه إلى ${creditor.name}`);
  } else {
    for (const i of owned) {
      returnBuildings(state, i);
      state.props[i] = { owner: null, houses: 0, mortgaged: false };
    }
    log(state, `${p.name} أفلس! عادت أملاكه إلى البنك`);
  }
  p.cash = 0;
  p.getOut = 0;
  emit(events, { type: 'bankrupt', pid, to: creditorId || null });

  const left = activePlayers(state);
  if (left.length === 1) {
    state.winner = left[0].id;
    state.phase = 'ended';
    log(state, `🏆 ${left[0].name} يفوز بلعبة مِلْك عُمان!`);
    emit(events, { type: 'win', pid: left[0].id });
  } else if (state.players[state.turn].bankrupt) {
    advanceTurn(state, events);
  }
}

/** تسوية الديون تلقائيًا متى توفّر النقد */
function settleDebts(state, events) {
  let changed = true;
  while (changed) {
    changed = false;
    for (const debt of [...state.debts]) {
      const p = playerById(state, debt.pid);
      if (p.bankrupt) { state.debts = state.debts.filter(d => d !== debt); changed = true; continue; }
      if (p.cash >= debt.amount) {
        p.cash -= debt.amount;
        if (debt.to) playerById(state, debt.to).cash += debt.amount;
        state.debts = state.debts.filter(d => d !== debt);
        emit(events, { type: 'money', pid: debt.pid, delta: -debt.amount, to: debt.to, reason: debt.reason });
        log(state, `${p.name} سدّد ${debt.amount} ر.ع`);
        changed = true;
      }
    }
  }
}

function advanceTurn(state, events) {
  if (state.phase === 'ended') return;
  state.dice = null;
  state.doubles = 0;
  state.rollAgain = false;
  state.pendingBuy = null;
  state.rentMultiplier = 1;
  state.trades = [];
  for (let step = 1; step <= state.players.length; step++) {
    const next = (state.turn + step) % state.players.length;
    if (!state.players[next].bankrupt) {
      state.turn = next;
      break;
    }
  }
  state.turnCount += 1;
  if (state.maxTurns && state.turnCount >= state.maxTurns) {
    endByWealth(state, events);
    return;
  }
  state.phase = 'roll';
  const p = currentPlayer(state);
  emit(events, { type: 'turn', pid: p.id });
  log(state, `الدور على ${p.name}`);
}

/** نهاية بالنقاط: الأثرى صافي ثروة يفوز */
function endByWealth(state, events) {
  const ranked = activePlayers(state)
    .map(p => ({ id: p.id, name: p.name, worth: netWorth(state, p.id) }))
    .sort((a, b) => b.worth - a.worth);
  state.winner = ranked[0].id;
  state.phase = 'ended';
  state.standings = ranked;
  log(state, `انتهت المباراة بالنقاط — 🏆 ${ranked[0].name} بثروة ${ranked[0].worth} ر.ع`);
  emit(events, { type: 'win', pid: ranked[0].id, byWealth: true, standings: ranked });
}

/* ───────────────────────────────── المزاد ───────────────────────────────── */

function startAuction(state, events, index) {
  const bidders = activePlayers(state).map(p => p.id);
  state.auction = {
    index,
    active: bidders,
    turn: 0,
    high: 0,
    highBidder: null,
    passed: [],
  };
  state.pendingBuy = null;
  state.phase = 'auction';
  log(state, `مزاد على ${square(index).name} — المزايدة تبدأ من ١٠ ر.ع`);
  emit(events, { type: 'auctionStart', index });
}

function auctionNext(state, events) {
  const a = state.auction;
  const remaining = a.active.filter(id => !a.passed.includes(id));
  if (remaining.length === 0) {
    log(state, `لم يزايد أحد على ${square(a.index).name}`);
    emit(events, { type: 'auctionEnd', index: a.index, winner: null, amount: 0 });
    state.auction = null;
    state.phase = 'action';
    return;
  }
  if (remaining.length === 1 && a.highBidder === remaining[0]) {
    const winner = playerById(state, remaining[0]);
    winner.cash -= a.high;
    state.props[a.index].owner = winner.id;
    log(state, `${winner.name} فاز بمزاد ${square(a.index).name} بمبلغ ${a.high} ر.ع`);
    emit(events, { type: 'auctionEnd', index: a.index, winner: winner.id, amount: a.high });
    state.auction = null;
    state.phase = 'action';
    return;
  }
  // انتقل إلى المزايد التالي غير المنسحب
  for (let step = 1; step <= a.active.length; step++) {
    const idx = (a.turn + step) % a.active.length;
    if (!a.passed.includes(a.active[idx])) { a.turn = idx; break; }
  }
  emit(events, { type: 'auctionTurn', pid: a.active[a.turn] });
}

export const auctionBidder = state => (state.auction ? state.auction.active[state.auction.turn] : null);

/* ─────────────────────────── الإجراءات المتاحة ─────────────────────────── */

export function legalActions(state, pid) {
  const out = [];
  if (state.phase === 'ended') return out;
  const p = playerById(state, pid);
  if (!p || p.bankrupt) return out;
  const isTurn = currentPlayer(state).id === pid;
  const myDebt = debtOf(state, pid);

  if (myDebt) {
    out.push({ type: 'DECLARE_BANKRUPT' });
  } else if (state.phase === 'auction') {
    if (auctionBidder(state) === pid) {
      out.push({ type: 'BID' }, { type: 'PASS_BID' });
    }
  } else if (isTurn && state.debts.length === 0) {
    if (state.phase === 'roll') {
      out.push({ type: 'ROLL' });
      if (p.jail) {
        if (p.cash >= JAIL_FINE) out.push({ type: 'PAY_BAIL' });
        if (p.getOut > 0) out.push({ type: 'USE_JAIL_CARD' });
      }
    } else if (state.phase === 'buy') {
      const price = square(state.pendingBuy).price;
      if (p.cash >= price) out.push({ type: 'BUY' });
      out.push({ type: 'AUCTION' });
    } else if (state.phase === 'action') {
      out.push({ type: 'END_TURN' });
    }
  }

  // إدارة الأملاك متاحة في كل وقت عدا المزاد والنهاية
  if (state.phase !== 'auction') {
    for (const i of OWNABLE) {
      if (state.props[i].owner !== pid) continue;
      if (!myDebt && canBuildOn(state, pid, i) && p.cash >= square(i).house) out.push({ type: 'BUILD', index: i });
      if (canSellHouseOn(state, pid, i)) out.push({ type: 'SELL_HOUSE', index: i });
      if (canMortgage(state, pid, i)) out.push({ type: 'MORTGAGE', index: i });
      if (!myDebt && canUnmortgage(state, pid, i)) out.push({ type: 'UNMORTGAGE', index: i });
    }
    out.push({ type: 'PROPOSE_TRADE' });
    for (const t of state.trades) if (t.to === pid) out.push({ type: 'RESPOND_TRADE', tradeId: t.id });
  }
  return out;
}

/* ─────────────────────────── تطبيق إجراء ─────────────────────────── */

export function applyAction(state, pid, action) {
  const events = [];
  const next = clone(state);
  const err = m => ({ state, events: [], error: m });

  if (next.phase === 'ended') return err('انتهت اللعبة');
  const p = playerById(next, pid);
  if (!p) return err('لاعب غير معروف');
  if (p.bankrupt) return err('اللاعب مفلس');

  const isTurn = currentPlayer(next).id === pid;
  const myDebt = debtOf(next, pid);
  const managing = ['BUILD', 'SELL_HOUSE', 'MORTGAGE', 'UNMORTGAGE', 'PROPOSE_TRADE', 'RESPOND_TRADE', 'CANCEL_TRADE'];

  if (!managing.includes(action.type) && next.debts.length > 0 && action.type !== 'DECLARE_BANKRUPT') {
    if (!myDebt) return err('هناك دَين معلّق — انتظر تسويته');
  }

  switch (action.type) {
    /* ── رمي النرد ── */
    case 'ROLL': {
      if (!isTurn || next.phase !== 'roll') return err('ليس وقت الرمي');
      const d1 = rollDie(next), d2 = rollDie(next);
      const sum = d1 + d2;
      const isDouble = d1 === d2;
      next.dice = [d1, d2];
      emit(events, { type: 'dice', pid, dice: [d1, d2] });
      log(next, `${p.name} رمى ${d1} و ${d2}`);

      if (p.jail) {
        if (isDouble) {
          p.jail = false; p.jailTurns = 0;
          log(next, `${p.name} خرج من السجن برمية مزدوجة`);
          moveTo(next, events, pid, (p.pos + sum) % 40);
          resolveLanding(next, events, pid, sum);
        } else {
          p.jailTurns += 1;
          if (p.jailTurns >= 3) {
            log(next, `${p.name} أمضى ثلاثة أدوار — يدفع الكفالة ${JAIL_FINE} ر.ع`);
            charge(next, events, pid, JAIL_FINE, null, 'bail');
            p.jail = false; p.jailTurns = 0;
            moveTo(next, events, pid, (p.pos + sum) % 40);
            resolveLanding(next, events, pid, sum);
          } else {
            log(next, `${p.name} ما زال في قلعة الجلالي (${p.jailTurns}/٣)`);
          }
        }
        if (next.phase === 'roll') next.phase = 'action';
        next.rollAgain = false;
        break;
      }

      if (isDouble) {
        next.doubles += 1;
        if (next.doubles >= 3) {
          log(next, `${p.name} رمى ثلاث مزدوجات متتالية!`);
          sendToJail(next, events, pid);
          next.phase = 'action';
          break;
        }
      } else next.doubles = 0;

      moveTo(next, events, pid, (p.pos + sum) % 40);
      resolveLanding(next, events, pid, sum);
      next.rollAgain = isDouble && !p.jail;
      if (next.phase === 'roll') next.phase = 'action';
      break;
    }

    case 'PAY_BAIL': {
      if (!isTurn || next.phase !== 'roll' || !p.jail) return err('غير ممكن الآن');
      if (p.cash < JAIL_FINE) return err('لا يكفي الرصيد');
      p.cash -= JAIL_FINE;
      p.jail = false; p.jailTurns = 0;
      emit(events, { type: 'money', pid, delta: -JAIL_FINE, to: null, reason: 'bail' });
      log(next, `${p.name} دفع الكفالة وخرج من السجن`);
      break;
    }

    case 'USE_JAIL_CARD': {
      if (!isTurn || next.phase !== 'roll' || !p.jail) return err('غير ممكن الآن');
      if (p.getOut < 1) return err('لا تملك بطاقة خروج');
      p.getOut -= 1; p.jail = false; p.jailTurns = 0;
      log(next, `${p.name} استخدم بطاقة العفو وخرج من السجن`);
      emit(events, { type: 'useCard', pid });
      break;
    }

    /* ── الشراء أو المزاد ── */
    case 'BUY': {
      if (!isTurn || next.phase !== 'buy') return err('لا يوجد عقار معروض');
      const index = next.pendingBuy;
      const sq = square(index);
      if (p.cash < sq.price) return err('لا يكفي الرصيد');
      p.cash -= sq.price;
      next.props[index].owner = pid;
      next.pendingBuy = null;
      next.phase = 'action';
      emit(events, { type: 'buy', pid, index, amount: sq.price });
      log(next, `${p.name} اشترى ${sq.name} بـ ${sq.price} ر.ع`);
      break;
    }

    case 'AUCTION': {
      if (!isTurn || next.phase !== 'buy') return err('لا يوجد عقار معروض');
      startAuction(next, events, next.pendingBuy);
      break;
    }

    case 'BID': {
      if (next.phase !== 'auction') return err('لا يوجد مزاد');
      if (auctionBidder(next) !== pid) return err('ليس دورك في المزاد');
      const a = next.auction;
      const amount = Math.floor(action.amount || 0);
      const min = a.high > 0 ? a.high + 1 : 10;
      if (amount < min) return err(`أقل مزايدة ${min} ر.ع`);
      if (amount > p.cash) return err('المبلغ أكبر من رصيدك');
      a.high = amount;
      a.highBidder = pid;
      emit(events, { type: 'bid', pid, amount });
      log(next, `${p.name} زايد بـ ${amount} ر.ع`);
      auctionNext(next, events);
      break;
    }

    case 'PASS_BID': {
      if (next.phase !== 'auction') return err('لا يوجد مزاد');
      if (auctionBidder(next) !== pid) return err('ليس دورك في المزاد');
      next.auction.passed.push(pid);
      log(next, `${p.name} انسحب من المزاد`);
      auctionNext(next, events);
      break;
    }

    /* ── إدارة الأملاك ── */
    case 'BUILD': {
      const i = action.index;
      if (myDebt) return err('سدّد دينك أولًا');
      if (!canBuildOn(next, pid, i)) return err('لا يمكن البناء هنا');
      const sq = square(i);
      if (p.cash < sq.house) return err('لا يكفي الرصيد');
      const st = next.props[i];
      p.cash -= sq.house;
      if (st.houses === 4) { st.houses = 5; next.bank.hotels -= 1; next.bank.houses += 4; }
      else { st.houses += 1; next.bank.houses -= 1; }
      emit(events, { type: 'build', pid, index: i, houses: st.houses });
      log(next, `${p.name} بنى في ${sq.name} (${st.houses === 5 ? 'قلعة' : st.houses + ' بيت'})`);
      break;
    }

    case 'SELL_HOUSE': {
      const i = action.index;
      if (!canSellHouseOn(next, pid, i)) return err('لا يمكن البيع هنا');
      const sq = square(i);
      const st = next.props[i];
      if (st.houses === 5) { st.houses = 4; next.bank.hotels += 1; next.bank.houses -= 4; }
      else { st.houses -= 1; next.bank.houses += 1; }
      p.cash += Math.floor(sq.house / 2);
      emit(events, { type: 'sell', pid, index: i, houses: st.houses });
      log(next, `${p.name} باع بناءً في ${sq.name} بـ ${Math.floor(sq.house / 2)} ر.ع`);
      break;
    }

    case 'MORTGAGE': {
      const i = action.index;
      if (!canMortgage(next, pid, i)) return err('لا يمكن الرهن');
      next.props[i].mortgaged = true;
      p.cash += mortgageValue(i);
      emit(events, { type: 'mortgage', pid, index: i });
      log(next, `${p.name} رهن ${square(i).name} بـ ${mortgageValue(i)} ر.ع`);
      break;
    }

    case 'UNMORTGAGE': {
      const i = action.index;
      if (myDebt) return err('سدّد دينك أولًا');
      if (!canUnmortgage(next, pid, i)) return err('لا يمكن فك الرهن');
      p.cash -= unmortgageCost(i);
      next.props[i].mortgaged = false;
      emit(events, { type: 'unmortgage', pid, index: i });
      log(next, `${p.name} فكّ رهن ${square(i).name}`);
      break;
    }

    /* ── المقايضة ── */
    case 'PROPOSE_TRADE': {
      const { to, give = {}, want = {} } = action;
      const other = playerById(next, to);
      if (!other || other.bankrupt || other.id === pid) return err('طرف غير صالح');
      const giveProps = give.props || [], wantProps = want.props || [];
      if (giveProps.some(i => next.props[i].owner !== pid)) return err('عقار ليس ملكك');
      if (wantProps.some(i => next.props[i].owner !== to)) return err('عقار ليس ملك الطرف الآخر');
      if ([...giveProps, ...wantProps].some(i => square(i).type === 'prop' && groupHouses(next, square(i).group) > 0))
        return err('بِع المباني قبل مقايضة عقار من هذه المجموعة');
      if ((give.cash || 0) > p.cash || (want.cash || 0) > other.cash) return err('نقد غير متوفر');
      if ((give.cards || 0) > p.getOut || (want.cards || 0) > other.getOut) return err('بطاقات غير متوفرة');
      const trade = {
        id: `t${next.log.length}_${pid}_${to}`,
        from: pid, to,
        give: { cash: give.cash || 0, props: giveProps, cards: give.cards || 0 },
        want: { cash: want.cash || 0, props: wantProps, cards: want.cards || 0 },
      };
      next.trades = next.trades.filter(t => !(t.from === pid && t.to === to));
      next.trades.push(trade);
      p.lastTradeTurn = next.turnCount;
      emit(events, { type: 'tradeOffer', trade });
      log(next, `${p.name} عرض مقايضة على ${other.name}`);
      break;
    }

    case 'RESPOND_TRADE': {
      const t = next.trades.find(x => x.id === action.tradeId);
      if (!t) return err('عرض غير موجود');
      if (t.to !== pid) return err('العرض ليس لك');
      next.trades = next.trades.filter(x => x.id !== t.id);
      if (!action.accept) {
        log(next, `${p.name} رفض المقايضة`);
        emit(events, { type: 'tradeResult', trade: t, accepted: false });
        break;
      }
      const from = playerById(next, t.from);
      if (t.give.cash > from.cash || t.want.cash > p.cash) return err('النقد لم يعد متوفرًا');
      if (t.give.props.some(i => next.props[i].owner !== from.id) || t.want.props.some(i => next.props[i].owner !== pid))
        return err('تغيّرت ملكية العقارات');
      from.cash -= t.give.cash; p.cash += t.give.cash;
      p.cash -= t.want.cash; from.cash += t.want.cash;
      from.getOut -= t.give.cards; p.getOut += t.give.cards;
      p.getOut -= t.want.cards; from.getOut += t.want.cards;
      for (const i of t.give.props) next.props[i].owner = pid;
      for (const i of t.want.props) next.props[i].owner = from.id;
      emit(events, { type: 'tradeResult', trade: t, accepted: true });
      log(next, `تمت المقايضة بين ${from.name} و ${p.name}`);
      break;
    }

    case 'CANCEL_TRADE': {
      next.trades = next.trades.filter(t => t.id !== action.tradeId || t.from !== pid);
      break;
    }

    /* ── الدين والإفلاس ── */
    case 'DECLARE_BANKRUPT': {
      if (!myDebt) return err('لا دَين عليك');
      bankruptPlayer(next, events, pid, myDebt.to);
      break;
    }

    /* ── إنهاء الدور ── */
    case 'END_TURN': {
      if (!isTurn) return err('ليس دورك');
      if (next.phase !== 'action') return err('أكمل دورك أولًا');
      if (next.debts.length > 0) return err('هناك دَين معلّق');
      if (next.rollAgain && !p.jail) {
        next.rollAgain = false;
        next.phase = 'roll';
        log(next, `${p.name} يرمي مرة أخرى (مزدوجة)`);
        emit(events, { type: 'rollAgain', pid });
      } else {
        advanceTurn(next, events);
      }
      break;
    }

    default:
      return err('إجراء غير معروف');
  }

  settleDebts(next, events);
  if (next.phase !== 'ended') {
    const left = activePlayers(next);
    if (left.length === 1) {
      next.winner = left[0].id;
      next.phase = 'ended';
      log(next, `🏆 ${left[0].name} يفوز بلعبة مِلْك عُمان!`);
      emit(events, { type: 'win', pid: left[0].id });
    }
  }
  return { state: next, events, error: null };
}

export { BOARD, GROUPS, GROUP_MEMBERS, square, isOwnable, mortgageValue, unmortgageCost };
