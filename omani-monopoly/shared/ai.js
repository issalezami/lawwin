// سياسة قرار البوت — دالة نقية تُعطى الحالة وتعيد إجراءً واحدًا.
// نفس الملف يستخدمه الخادم (لاعب آلي في غرفة أونلاين) والمتصفح (الوضع المحلي).

import {
  BOARD, GROUP_MEMBERS, OWNABLE, JAIL_FINE, square, isOwnable, mortgageValue, unmortgageCost,
} from './board.js';
import {
  playerById, currentPlayer, debtOf, ownsGroup, canBuildOn, canSellHouseOn,
  canMortgage, canUnmortgage, auctionBidder, netWorth, rentFor,
} from './engine.js';

// المستويات تختلف في «الكفاءة» لا في الإنفاق فقط:
//   risk      كم يحتفظ من نقد مقابل أعلى إيجار معرَّض له
//   houseCap  سقف البناء قبل توفّر سيولة كبيرة (٣ بيوت هي أفضل عائد لكل ريال)
//   earlyRush شراء مندفع في بداية المباراة
const LEVELS = {
  easy:   { buyRatio: 0.55, bidMax: 0.75, buildCash: 320, tradeEager: 0.2, risk: 1.5,  houseCap: 3, earlyRush: false, sloppy: 3 },
  normal: { buyRatio: 0.40, bidMax: 1.00, buildCash: 240, tradeEager: 0.5, risk: 1.1,  houseCap: 5, earlyRush: false, sloppy: 0 },
  hard:   { buyRatio: 0.35, bidMax: 1.25, buildCash: 200, tradeEager: 0.9, risk: 1.0,  houseCap: 5, earlyRush: true,  sloppy: 0 },
};

/** أعلى إيجار يمكن أن يدفعه هذا اللاعب لو حطّ على أسوأ مربع لخصومه */
function maxExposure(state, pid) {
  let worst = 0;
  for (const i of OWNABLE) {
    const st = state.props[i];
    if (!st.owner || st.owner === pid || st.mortgaged) continue;
    const rent = rentFor(state, i, 7);
    if (rent > worst) worst = rent;
  }
  return worst;
}

/** الاحتياطي النقدي الذي يحاول البوت ألا ينزل تحته */
function reserveFor(state, pid, cfg) {
  const early = state.turnCount < state.players.length * 12;
  const base = Math.max(cfg.buildCash, Math.floor(maxExposure(state, pid) * cfg.risk));
  if (early && cfg.earlyRush) return Math.min(base, 140);
  return base;
}

/** تقدير قيمة عقار للبوت: السعر + مكافأة إن كان يقرّبه من احتكار مجموعة */
function valueOf(state, pid, index) {
  const sq = square(index);
  let value = sq.price;
  if (sq.type === 'prop') {
    const members = GROUP_MEMBERS[sq.group];
    const mine = members.filter(i => state.props[i].owner === pid).length;
    const free = members.filter(i => !state.props[i].owner).length;
    if (mine === members.length - 1) value *= 1.9;          // يكمل الاحتكار
    else if (mine > 0) value *= 1.35;
    else if (free === members.length) value *= 1.1;
    // المجموعات البرتقالية والحمراء الأكثر إصابة بعد السجن
    if (['amber', 'crimson', 'gold'].includes(sq.group)) value *= 1.15;
  } else if (sq.type === 'rail') {
    const owned = BOARD.filter(s => s.type === 'rail' && state.props[s.i].owner === pid).length;
    value *= 1 + owned * 0.25;
  } else if (sq.type === 'utility') {
    value *= 0.75;
  }
  return value;
}

/** كم نقدًا يستطيع اللاعب تدبيره ببيع المباني ورهن العقارات */
export function raisableCash(state, pid) {
  let total = playerById(state, pid).cash;
  for (const i of OWNABLE) {
    const st = state.props[i];
    if (st.owner !== pid) continue;
    if (st.houses) total += Math.floor((st.houses * square(i).house) / 2);
    if (!st.mortgaged) total += mortgageValue(i);
  }
  return total;
}

/** إجراء تدبير مال واحد (للسداد) أو null إن لم يبقَ شيء */
function raiseFunds(state, pid) {
  // بِع المباني أولًا من أرخص المجموعات
  const sellable = OWNABLE
    .filter(i => canSellHouseOn(state, pid, i))
    .sort((a, b) => square(a).price - square(b).price);
  if (sellable.length) return { type: 'SELL_HOUSE', index: sellable[0] };

  // ثم ارهن ما لا يكمل احتكارًا
  const mortgageable = OWNABLE
    .filter(i => canMortgage(state, pid, i))
    .sort((a, b) => {
      const sa = square(a), sb = square(b);
      const ma = sa.type === 'prop' && ownsGroup(state, pid, sa.group) ? 1 : 0;
      const mb = sb.type === 'prop' && ownsGroup(state, pid, sb.group) ? 1 : 0;
      if (ma !== mb) return ma - mb;
      return mortgageValue(a) - mortgageValue(b);
    });
  if (mortgageable.length) return { type: 'MORTGAGE', index: mortgageable[0] };
  return null;
}

/**
 * القرار التالي للبوت، أو null إن لم يكن مطالَبًا بشيء.
 * @returns {{type:string,[k:string]:any}|null}
 */
export function botAction(state, pid) {
  if (state.phase === 'ended') return null;
  const p = playerById(state, pid);
  if (!p || p.bankrupt) return null;
  const cfg = LEVELS[p.botLevel] || LEVELS.normal;

  // ١) دَين مستحق: دبّر المال أو أعلن الإفلاس
  const debt = debtOf(state, pid);
  if (debt) {
    const raise = raiseFunds(state, pid);
    if (raise) return raise;
    return { type: 'DECLARE_BANKRUPT' };
  }
  if (state.debts.length > 0) return null;   // لاعب آخر يسوّي دينه

  // ٢) المزاد
  if (state.phase === 'auction') {
    if (auctionBidder(state) !== pid) return null;
    const a = state.auction;
    const value = valueOf(state, pid, a.index);
    const cap = Math.min(p.cash, Math.floor(value * cfg.bidMax));
    const min = a.high > 0 ? a.high + 1 : 10;
    const keepCash = p.cash < 300 ? 60 : 0;
    if (a.highBidder === pid) return null;   // ينتظر دوره التالي
    if (min <= cap - keepCash) {
      const step = Math.max(1, Math.floor(value * 0.06));
      return { type: 'BID', amount: Math.min(cap, min + (a.high > 0 ? step : 0)) };
    }
    return { type: 'PASS_BID' };
  }

  const isTurn = currentPlayer(state).id === pid;

  // ٣) الردّ على عروض المقايضة الموجّهة إليه
  const offer = state.trades.find(t => t.to === pid);
  if (offer) {
    const gain = offer.give.props.reduce((s, i) => s + valueOf(state, pid, i), 0) + offer.give.cash;
    let loss = offer.want.props.reduce((s, i) => s + valueOf(state, pid, i), 0) + offer.want.cash;
    // علاوة إن كان العرض يمنح الخصم احتكارًا كاملًا
    const givesMonopoly = offer.want.props.some(i => {
      const sq = square(i);
      if (sq.type !== 'prop') return false;
      return GROUP_MEMBERS[sq.group].every(j => j === i || state.props[j].owner === offer.from);
    });
    if (givesMonopoly) loss *= 1.5;
    const affordable = offer.want.cash <= p.cash - 100;
    return { type: 'RESPOND_TRADE', tradeId: offer.id, accept: affordable && gain > loss };
  }

  if (!isTurn) return null;

  // ٤) الشراء أو إحالة العقار إلى المزاد
  if (state.phase === 'buy') {
    const index = state.pendingBuy;
    const price = square(index).price;
    const value = valueOf(state, pid, index);
    // البوت السهل يتردّد أحيانًا فيضيّع عقارًا جيدًا (قرار حتمي، لا عشوائية)
    if (cfg.sloppy && (state.turnCount + p.seat) % cfg.sloppy === 0) return { type: 'AUCTION' };
    const cushion = Math.floor(reserveFor(state, pid, cfg) * cfg.buyRatio * 2);
    if (p.cash - price >= cushion && value >= price * 0.9) return { type: 'BUY' };
    if (p.cash >= price && value >= price * 1.4) return { type: 'BUY' };   // يكمل احتكارًا: يشتري ولو ضاقت السيولة
    return { type: 'AUCTION' };
  }

  // ٥) الخروج من السجن
  if (state.phase === 'roll' && p.jail) {
    if (p.getOut > 0) return { type: 'USE_JAIL_CARD' };
    // في بداية اللعبة يفضّل الخروج، وفي آخرها البقاء آمنًا
    const early = state.turnCount < state.players.length * 12;
    if (early && p.cash > JAIL_FINE + 150) return { type: 'PAY_BAIL' };
    return { type: 'ROLL' };
  }

  if (state.phase === 'roll') return { type: 'ROLL' };

  // ٦) في مرحلة الإجراء: فُكّ الرهن ثم ابنِ ثم أنهِ الدور
  if (state.phase === 'action') {
    const reserve = reserveFor(state, pid, cfg);

    const unmort = OWNABLE.filter(i =>
      canUnmortgage(state, pid, i) && p.cash - unmortgageCost(i) > reserve + 150);
    if (unmort.length) return { type: 'UNMORTGAGE', index: unmort[0] };

    // سقف البناء يُرفع متى توفّرت سيولة مريحة
    const cap = p.cash > 700 ? 5 : cfg.houseCap;
    const buildable = OWNABLE
      .filter(i => canBuildOn(state, pid, i)
        && state.props[i].houses < cap
        && p.cash - square(i).house >= reserve)
      // ابنِ أولًا حيث العائد على كل ريال أعلى (إيجار ٣ بيوت ÷ تكلفة البيت)
      .sort((a, b) => (square(b).rent[3] / square(b).house) - (square(a).rent[3] / square(a).house));
    if (buildable.length) return { type: 'BUILD', index: buildable[0] };

    // عرض مقايضة بسيط: عقار يكمل احتكار الخصم مقابل عقار يكملني + فرق نقدي
    const trade = maybeProposeTrade(state, pid, cfg);
    if (trade) return trade;

    return { type: 'END_TURN' };
  }
  return null;
}

function maybeProposeTrade(state, pid, cfg) {
  if (state.trades.some(t => t.from === pid)) return null;
  if (cfg.tradeEager < 0.25) return null;
  const p = playerById(state, pid);
  if (p.lastTradeTurn === state.turnCount) return null;   // عرض واحد لكل دور

  for (const group of Object.keys(GROUP_MEMBERS)) {
    const members = GROUP_MEMBERS[group];
    const mine = members.filter(i => state.props[i].owner === pid);
    if (mine.length !== members.length - 1) continue;
    const missing = members.find(i => state.props[i].owner && state.props[i].owner !== pid);
    if (missing == null) continue;
    const holder = state.props[missing].owner;
    if (state.props[missing].houses > 0) continue;

    // ابحث عن عقار عندي يكمل احتكارًا للطرف الآخر أو عقار فائض
    const spare = OWNABLE.find(i => {
      const st = state.props[i];
      if (st.owner !== pid || st.houses > 0 || st.mortgaged) return false;
      const sq = square(i);
      if (sq.type !== 'prop') return false;
      if (GROUP_MEMBERS[sq.group].every(j => state.props[j].owner === pid)) return false;
      const theirs = GROUP_MEMBERS[sq.group].filter(j => state.props[j].owner === holder).length;
      return theirs === GROUP_MEMBERS[sq.group].length - 1;
    });

    // ما يقنع الخصم: تقييمه للعقار مضروبًا في علاوة الاحتكار
    const target = Math.ceil(valueOf(state, holder, missing) * 1.55);
    const potential = g => GROUP_MEMBERS[g].reduce((s, i) => s + square(i).rent[3], 0);

    // (أ) مقايضة يكسب فيها الطرفان احتكارًا — الأفضل دائمًا
    if (spare != null && potential(group) >= potential(square(spare).group)) {
      const spareValue = valueOf(state, holder, spare);
      const topUp = Math.min(Math.floor(p.cash * 0.12), Math.max(0, target - spareValue));
      if (spareValue + topUp > target * 0.98) {
        return {
          type: 'PROPOSE_TRADE',
          to: holder,
          give: { cash: topUp, props: [spare], cards: 0 },
          want: { cash: 0, props: [missing], cards: 0 },
        };
      }
    }

    // (ب) شراء نقدي حين تسمح السيولة — يبقي اللعبة تتقدّم نحو الاحتكارات
    const budget = Math.min(Math.floor(p.cash * 0.35), p.cash - reserveFor(state, pid, cfg));
    if (budget >= target) {
      return {
        type: 'PROPOSE_TRADE',
        to: holder,
        give: { cash: target, props: [], cards: 0 },
        want: { cash: 0, props: [missing], cards: 0 },
      };
    }
  }
  return null;
}

export { LEVELS as BOT_LEVELS, netWorth, isOwnable };
