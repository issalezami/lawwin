// واجهة اللعب: لوحة اللاعبين، شريط الإجراءات، النوافذ (شراء، مزاد، مقايضة، عقار، النهاية).

import {
  GROUPS, TOKENS, OWNABLE, JAIL_FINE,
  square, isOwnable, mortgageValue, unmortgageCost, RAIL_RENT, UTILITY_MULT,
} from '../../shared/board.js';
import {
  legalActions, playerById, currentPlayer, auctionBidder, debtOf,
  ownsGroup, canBuildOn, canSellHouseOn, canMortgage, canUnmortgage, netWorth,
} from '../../shared/engine.js';
import { icon } from './svg.js';
import { num, money, esc, el, $ } from './util.js';
import { tokenIcon } from './render.js';

let onAction = () => {};
let getControlled = () => new Set();
let modalKey = null;

export function initUI(opts) {
  onAction = opts.onAction;
  getControlled = opts.getControlled;
  $('#modal-root').querySelector('.modal-backdrop').addEventListener('click', () => {
    if (modalKey && modalKey.startsWith('info')) closeModal();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && modalKey?.startsWith('info')) closeModal(); });
}

/* ═══ الشاشات ═══ */

export function showScreen(id) {
  for (const s of document.querySelectorAll('.screen')) s.classList.toggle('show', s.id === id);
}

/* ═══ من يتحكم الآن ═══ */

/** اللاعب الذي تُعرض واجهته الآن (صاحب القرار المطلوب إن كان تحت سيطرتنا) */
export function viewerId(state) {
  const mine = getControlled();
  if (!state) return null;
  const debtor = state.debts?.find(d => mine.has(d.pid));
  if (debtor) return debtor.pid;
  if (state.phase === 'auction') {
    const bidder = auctionBidder(state);
    if (mine.has(bidder)) return bidder;
  }
  const offer = state.trades?.find(t => mine.has(t.to));
  if (offer) return offer.to;
  const cur = currentPlayer(state);
  if (cur && mine.has(cur.id)) return cur.id;
  return [...mine][0] ?? null;
}

/* ═══ لوحة اللاعبين ═══ */

export function renderPlayers(state) {
  const box = $('#players');
  const mine = getControlled();
  box.innerHTML = '';
  for (const p of state.players) {
    const tok = TOKENS.find(t => t.id === p.token) || TOKENS[0];
    const owned = OWNABLE.filter(i => state.props[i].owner === p.id).length;
    const isTurn = state.players[state.turn]?.id === p.id && state.phase !== 'ended';
    const card = el('div', `pcard${isTurn ? ' turn' : ''}${p.bankrupt ? ' dead' : ''}`);
    card.style.setProperty('--pc', tok.color);
    card.dataset.p = p.id;
    card.innerHTML = `
      <div class="avatar">${icon(tokenIcon(p.token))}</div>
      <div>
        <div class="pname">${esc(p.name)}
          ${mine.has(p.id) ? '<span class="badge-mini you">أنت</span>' : ''}
          ${p.isBot ? '<span class="badge-mini bot">آلي</span>' : ''}
          ${p.jail ? '<span class="badge-mini">سجن</span>' : ''}
          ${!p.connected && !p.isBot ? '<span class="badge-mini off">منقطع</span>' : ''}
        </div>
        <div class="pmeta">${num(owned)} عقارًا · ثروة ${money(netWorth(state, p.id))}${p.getOut ? ` · ${num(p.getOut)} بطاقة عفو` : ''}</div>
      </div>
      <div class="pcash">${money(p.cash)}</div>`;
    box.appendChild(card);
  }
}

export function popMoney(pid, delta) {
  const card = document.querySelector(`.pcard[data-p="${pid}"]`);
  if (!card) return;
  const pop = el('span', `money-pop ${delta >= 0 ? 'plus' : 'minus'}`, `${delta >= 0 ? '+' : '−'}${num(Math.abs(delta))}`);
  card.appendChild(pop);
  setTimeout(() => pop.remove(), 1300);
}

/* ═══ شريط الإجراءات ═══ */

export function renderActions(state) {
  const bar = $('#action-bar');
  bar.innerHTML = '';
  if (!state || state.phase === 'ended') return;

  const vid = viewerId(state);
  if (!vid) return;
  const p = playerById(state, vid);
  const acts = legalActions(state, vid);
  const has = t => acts.some(a => a.type === t);
  const add = (label, action, cls = '') => {
    const b = el('button', `btn ${cls}`, label);
    b.addEventListener('click', () => onAction(vid, action));
    bar.appendChild(b);
  };

  const myDebt = debtOf(state, vid);
  if (myDebt) {
    bar.appendChild(el('div', 'hint', `عليك دَين ${money(myDebt.amount)} — بِع أو ارهن لتسديده`));
    bar.appendChild(manageBtn(state, vid));
    add('إعلان الإفلاس', { type: 'DECLARE_BANKRUPT' }, 'danger');
    return;
  }

  if (state.phase === 'auction') {
    if (auctionBidder(state) === vid) {
      const b = el('button', 'btn', 'المزايدة');
      b.onclick = () => openAuction(state);
      bar.appendChild(b);
    } else {
      bar.appendChild(el('div', 'hint', 'جارٍ المزاد…'));
    }
    return;
  }

  const offer = state.trades?.find(t => t.to === vid);
  if (offer) {
    const b = el('button', 'btn', 'عرض مقايضة وصلك');
    b.onclick = () => openTradeOffer(state, offer, vid);
    bar.appendChild(b);
  }

  if (has('ROLL')) {
    if (p.jail) {
      add('حاول المزدوجة 🎲', { type: 'ROLL' });
      if (has('PAY_BAIL')) add(`ادفع الكفالة (${num(JAIL_FINE)})`, { type: 'PAY_BAIL' }, 'ghost');
      if (has('USE_JAIL_CARD')) add('استخدم بطاقة العفو', { type: 'USE_JAIL_CARD' }, 'ghost');
    } else {
      add('ارمِ النرد 🎲', { type: 'ROLL' });
    }
  }
  if (state.phase === 'buy' && currentPlayer(state).id === vid) {
    const sq = square(state.pendingBuy);
    if (has('BUY')) add(`اشترِ ${sq.name} (${money(sq.price)})`, { type: 'BUY' });
    add('للمزاد', { type: 'AUCTION' }, 'ghost');
  }
  if (has('END_TURN')) add(state.rollAgain ? 'مزدوجة — ارمِ ثانية' : 'أنهِ الدور', { type: 'END_TURN' });

  bar.appendChild(manageBtn(state, vid));
  if (state.players.filter(x => !x.bankrupt).length > 1) {
    const t = el('button', 'btn small ghost', 'مقايضة');
    t.onclick = () => openTradeBuilder(state, vid);
    bar.appendChild(t);
  }
}

function manageBtn(state, vid) {
  const b = el('button', 'btn small ghost', 'إدارة الأملاك');
  b.onclick = () => openManage(state, vid);
  return b;
}

/* ═══ السجل والأملاك ═══ */

let lastLogN = -1;
export function renderLog(state) {
  const list = $('#log');
  const entries = state.log || [];
  if (!entries.length) return;
  if (entries[0].n > lastLogN + 1 && lastLogN !== -1) lastLogN = entries[0].n - 1;
  for (const e of entries) {
    if (e.n <= lastLogN) continue;
    // نُوحّد الأرقام إلى الصيغة العربية-الهندية كبقية الواجهة
    const li = el('li', /🏆|أفلس|احتكار/.test(e.text) ? 'big' : '', num(esc(e.text)));
    list.appendChild(li);
    lastLogN = e.n;
  }
  while (list.children.length > 90) list.firstChild.remove();
  list.parentElement.scrollTop = list.parentElement.scrollHeight;
}
export const resetLog = () => { lastLogN = -1; $('#log').innerHTML = ''; };

export function renderAssets(state) {
  const panel = $('#panel-assets');
  const vid = viewerId(state);
  if (!vid) { panel.innerHTML = ''; return; }
  const owned = OWNABLE.filter(i => state.props[i].owner === vid);
  if (!owned.length) { panel.innerHTML = '<p class="hint">لا تملك عقارات بعد.</p>'; return; }
  let html = '';
  const groups = {};
  for (const i of owned) {
    const sq = square(i);
    const key = sq.group || (sq.type === 'rail' ? 'موانئ ومطارات' : 'مرافق');
    (groups[key] ||= []).push(i);
  }
  for (const [key, list] of Object.entries(groups)) {
    const label = GROUPS[key]?.name || key;
    const full = GROUPS[key] && ownsGroup(state, vid, key);
    html += `<div class="asset-group">${esc(label)}${full ? ' ★ احتكار' : ''}</div>`;
    for (const i of list) {
      const st = state.props[i];
      const sq = square(i);
      const build = st.houses === 5 ? 'قلعة' : st.houses ? `${num(st.houses)} بيت` : '—';
      html += `<div class="asset${st.mortgaged ? ' mortgaged' : ''}" data-i="${i}">
        <span class="swatch" style="--band:${GROUPS[sq.group]?.color || 'var(--gold-500)'}"></span>
        <span class="aname">${esc(sq.name)}</span>
        <span class="adet">${st.mortgaged ? 'مرهون' : build}</span>
      </div>`;
    }
  }
  panel.innerHTML = html;
  for (const node of panel.querySelectorAll('.asset')) {
    node.addEventListener('click', () => openDeed(state, +node.dataset.i));
  }
}

/* ═══ النوافذ ═══ */

export function openModal(key, html, wire) {
  modalKey = key;
  const root = $('#modal-root');
  const box = $('#modal');
  box.innerHTML = html;
  root.hidden = false;
  wire?.(box);
}

export function closeModal() {
  modalKey = null;
  $('#modal-root').hidden = true;
  $('#modal').innerHTML = '';
}

export const currentModal = () => modalKey;

/** بطاقة ملكية كاملة */
export function openDeed(state, i) {
  const sq = square(i);
  if (!isOwnable(i)) {
    openModal(`info-cell-${i}`, `
      <h3>${esc(sq.name)}</h3>
      <p class="sub">${esc(sq.sub || '')}</p>
      <div class="modal-actions"><button class="btn ghost" data-close>إغلاق</button></div>`, wireClose);
    return;
  }
  const st = state.props[i];
  const owner = st.owner ? playerById(state, st.owner) : null;
  const vid = viewerId(state);
  const band = GROUPS[sq.group]?.color || 'var(--gold-500)';

  let rents = '';
  if (sq.type === 'prop') {
    const labels = ['بدون بناء', 'بيت واحد', 'بيتان', 'ثلاثة بيوت', 'أربعة بيوت', 'قلعة'];
    rents = sq.rent.map((r, k) =>
      `<div class="row${st.houses === k ? ' hi' : ''}"><span>${labels[k]}</span><b>${money(r)}</b></div>`).join('');
    rents += `<div class="row"><span>احتكار المجموعة (بلا بناء)</span><b>${money(sq.rent[0] * 2)}</b></div>`;
    rents += `<div class="row"><span>تكلفة البيت / القلعة</span><b>${money(sq.house)}</b></div>`;
  } else if (sq.type === 'rail') {
    rents = RAIL_RENT.map((r, k) => `<div class="row"><span>${num(k + 1)} من الموانئ</span><b>${money(r)}</b></div>`).join('');
  } else {
    rents = UTILITY_MULT.map((m, k) => `<div class="row"><span>${num(k + 1)} من المرافق</span><b>${num(m)}× مجموع النرد</b></div>`).join('');
  }

  const canAct = vid && st.owner === vid;
  openModal(`info-deed-${i}`, `
    <div class="deed-band" style="--band:${band}"><span>${esc(GROUPS[sq.group]?.name || (sq.type === 'rail' ? 'موانئ ومطارات' : 'مرافق عامة'))}</span></div>
    <h3>${esc(sq.name)}</h3>
    <p class="sub">${esc(sq.sub || '')} · الثمن ${money(sq.price)}</p>
    <div class="rows">
      <div class="row"><span>المالك</span><b>${owner ? esc(owner.name) : 'البنك'}</b></div>
      <div class="row"><span>قيمة الرهن</span><b>${money(mortgageValue(i))}</b></div>
      ${st.mortgaged ? `<div class="row"><span>فكّ الرهن</span><b>${money(unmortgageCost(i))}</b></div>` : ''}
      ${rents}
    </div>
    <div class="modal-actions">
      ${canAct && canBuildOn(state, vid, i) ? `<button class="btn small" data-act="BUILD">ابنِ (${money(sq.house)})</button>` : ''}
      ${canAct && canSellHouseOn(state, vid, i) ? `<button class="btn small ghost" data-act="SELL_HOUSE">بِع بناءً</button>` : ''}
      ${canAct && canMortgage(state, vid, i) ? `<button class="btn small ghost" data-act="MORTGAGE">ارهن</button>` : ''}
      ${canAct && canUnmortgage(state, vid, i) ? `<button class="btn small ghost" data-act="UNMORTGAGE">فُكّ الرهن</button>` : ''}
      <button class="btn ghost" data-close>إغلاق</button>
    </div>`, box => {
    wireClose(box);
    for (const b of box.querySelectorAll('[data-act]')) {
      b.addEventListener('click', () => { onAction(vid, { type: b.dataset.act, index: i }); closeModal(); });
    }
  });
}

/** نافذة الشراء عند الوقوف على عقار حر */
function openBuy(state, vid) {
  const i = state.pendingBuy;
  if (i == null) return;
  if (modalKey === `buy-${i}`) return;
  const sq = square(i);
  const p = playerById(state, vid);
  const band = GROUPS[sq.group]?.color || 'var(--gold-500)';
  openModal(`buy-${i}`, `
    <div class="deed-band" style="--band:${band}"><span>عقار معروض</span></div>
    <h3>${esc(sq.name)}</h3>
    <p class="sub">${esc(sq.sub || '')}</p>
    <div class="rows">
      <div class="row hi"><span>الثمن</span><b>${money(sq.price)}</b></div>
      <div class="row"><span>رصيدك</span><b>${money(p.cash)}</b></div>
      <div class="row"><span>إيجار مبدئي</span><b>${money(sq.type === 'prop' ? sq.rent[0] : sq.type === 'rail' ? RAIL_RENT[0] : 0)}</b></div>
    </div>
    <div class="modal-actions">
      <button class="btn" data-buy ${p.cash < sq.price ? 'disabled' : ''}>اشترِ الآن</button>
      <button class="btn ghost" data-auction>اعرضه في المزاد</button>
    </div>
    <p class="hint">إن رفضت الشراء يُطرح العقار في مزاد بين جميع اللاعبين.</p>`, box => {
    box.querySelector('[data-buy]')?.addEventListener('click', () => { onAction(vid, { type: 'BUY' }); closeModal(); });
    box.querySelector('[data-auction]')?.addEventListener('click', () => { onAction(vid, { type: 'AUCTION' }); closeModal(); });
  });
}

/** نافذة المزاد */
export function openAuction(state) {
  const a = state.auction;
  if (!a) return;
  const bidder = auctionBidder(state);
  const mine = getControlled();
  if (!mine.has(bidder)) { if (modalKey?.startsWith('auction')) closeModal(); return; }
  const p = playerById(state, bidder);
  const sq = square(a.index);
  const min = a.high > 0 ? a.high + 1 : 10;
  openModal(`auction-${a.index}-${bidder}-${a.high}`, `
    <h3>مزاد: ${esc(sq.name)}</h3>
    <p class="sub">الثمن الأصلي ${money(sq.price)}</p>
    <div class="rows">
      <div class="row hi"><span>أعلى مزايدة</span><b>${a.high ? `${money(a.high)} — ${esc(playerById(state, a.highBidder)?.name || '')}` : 'لا مزايدات'}</b></div>
      <div class="row"><span>دورك: ${esc(p.name)}</span><b>رصيدك ${money(p.cash)}</b></div>
    </div>
    <div class="cash-row">
      <label for="bid">مزايدتك</label>
      <input type="text" id="bid" inputmode="numeric" value="${Math.min(p.cash, min)}">
    </div>
    <div class="modal-actions">
      <button class="btn" data-bid>زايِد</button>
      <button class="btn ghost" data-pass>انسحب</button>
    </div>`, box => {
    const input = box.querySelector('#bid');
    box.querySelector('[data-bid]').addEventListener('click', () => {
      const amount = parseInt(String(input.value).replace(/[^\d]/g, ''), 10);
      if (!amount || amount < min) return toast(`أقل مزايدة ${money(min)}`, 'bad');
      if (amount > p.cash) return toast('المبلغ أكبر من رصيدك', 'bad');
      onAction(bidder, { type: 'BID', amount });
    });
    box.querySelector('[data-pass]').addEventListener('click', () => onAction(bidder, { type: 'PASS_BID' }));
  });
}

/** نافذة إدارة كل الأملاك */
function openManage(state, vid) {
  const owned = OWNABLE.filter(i => state.props[i].owner === vid);
  const rows = owned.length ? owned.map(i => {
    const sq = square(i), st = state.props[i];
    const build = st.houses === 5 ? 'قلعة' : st.houses ? `${num(st.houses)} بيت` : '—';
    return `<div class="row">
      <span><span class="swatch" style="display:inline-block;width:9px;height:14px;border-radius:2px;background:${GROUPS[sq.group]?.color || 'var(--gold-500)'}"></span>
        ${esc(sq.name)} <small style="color:var(--ink-faint)">${st.mortgaged ? 'مرهون' : build}</small></span>
      <span style="display:flex;gap:.25rem">
        ${canBuildOn(state, vid, i) ? `<button class="btn small" data-act="BUILD" data-i="${i}">ابنِ</button>` : ''}
        ${canSellHouseOn(state, vid, i) ? `<button class="btn small ghost" data-act="SELL_HOUSE" data-i="${i}">بِع</button>` : ''}
        ${canMortgage(state, vid, i) ? `<button class="btn small ghost" data-act="MORTGAGE" data-i="${i}">ارهن</button>` : ''}
        ${canUnmortgage(state, vid, i) ? `<button class="btn small ghost" data-act="UNMORTGAGE" data-i="${i}">فُك</button>` : ''}
      </span></div>`;
  }).join('') : '<p class="hint">لا تملك عقارات.</p>';

  openModal('info-manage', `
    <h3>إدارة الأملاك</h3>
    <p class="sub">البناء يتطلب امتلاك المجموعة كاملة والبناء بالتساوي</p>
    <div class="rows">${rows}</div>
    <div class="modal-actions"><button class="btn ghost" data-close>إغلاق</button></div>`, box => {
    wireClose(box);
    for (const b of box.querySelectorAll('[data-act]')) {
      b.addEventListener('click', () => {
        onAction(vid, { type: b.dataset.act, index: +b.dataset.i });
        setTimeout(() => { if (modalKey === 'info-manage') openManage(window.__state, vid); }, 40);
      });
    }
  });
}

/** بانِي عرض المقايضة */
function openTradeBuilder(state, vid) {
  const others = state.players.filter(p => !p.bankrupt && p.id !== vid);
  if (!others.length) return;
  let target = others[0].id;
  const sel = { give: new Set(), want: new Set() };

  const propsOf = pid => OWNABLE.filter(i => state.props[i].owner === pid && state.props[i].houses === 0);
  const list = (pid, side) => propsOf(pid).map(i => {
    const sq = square(i);
    return `<label class="pick" data-side="${side}" data-i="${i}">
      <span class="swatch" style="--band:${GROUPS[sq.group]?.color || 'var(--gold-500)'}"></span>${esc(sq.name)}</label>`;
  }).join('') || '<p class="hint">لا عقارات متاحة</p>';

  const render = () => openModal('info-trade', `
    <h3>عرض مقايضة</h3>
    <p class="sub">اختر ما تعطيه وما تطلبه — العقارات التي عليها بناء غير قابلة للمقايضة</p>
    <div class="cash-row">
      <label for="tt">الطرف الآخر</label>
      <select id="tt">${others.map(o => `<option value="${o.id}" ${o.id === target ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select>
    </div>
    <div class="trade-cols">
      <div><h4>تعطي</h4><div class="pick-list">${list(vid, 'give')}</div>
        <div class="cash-row"><label>نقد</label><input type="text" id="give-cash" inputmode="numeric" value="0"></div></div>
      <div><h4>تطلب</h4><div class="pick-list">${list(target, 'want')}</div>
        <div class="cash-row"><label>نقد</label><input type="text" id="want-cash" inputmode="numeric" value="0"></div></div>
    </div>
    <div class="modal-actions">
      <button class="btn" data-send>أرسل العرض</button>
      <button class="btn ghost" data-close>إلغاء</button>
    </div>`, box => {
    wireClose(box);
    box.querySelector('#tt').addEventListener('change', e => { target = e.target.value; sel.want.clear(); render(); });
    for (const pick of box.querySelectorAll('.pick')) {
      const side = pick.dataset.side, i = +pick.dataset.i;
      if (sel[side].has(i)) pick.classList.add('on');
      pick.addEventListener('click', () => {
        sel[side].has(i) ? sel[side].delete(i) : sel[side].add(i);
        pick.classList.toggle('on');
      });
    }
    box.querySelector('[data-send]').addEventListener('click', () => {
      const gc = parseInt(box.querySelector('#give-cash').value.replace(/\D/g, ''), 10) || 0;
      const wc = parseInt(box.querySelector('#want-cash').value.replace(/\D/g, ''), 10) || 0;
      if (!sel.give.size && !sel.want.size && !gc && !wc) return toast('العرض فارغ', 'bad');
      onAction(vid, {
        type: 'PROPOSE_TRADE', to: target,
        give: { cash: gc, props: [...sel.give], cards: 0 },
        want: { cash: wc, props: [...sel.want], cards: 0 },
      });
      closeModal();
      toast('أُرسل العرض');
    });
  });
  render();
}

/** استعراض عرض مقايضة وارد */
function openTradeOffer(state, offer, vid) {
  const from = playerById(state, offer.from);
  const names = list => list.map(i => esc(square(i).name)).join('، ') || '—';
  openModal(`info-offer-${offer.id}`, `
    <h3>عرض من ${esc(from.name)}</h3>
    <div class="rows">
      <div class="row"><span>تحصل على</span><b>${names(offer.give.props)}${offer.give.cash ? ` + ${money(offer.give.cash)}` : ''}</b></div>
      <div class="row"><span>تتنازل عن</span><b>${names(offer.want.props)}${offer.want.cash ? ` + ${money(offer.want.cash)}` : ''}</b></div>
    </div>
    <div class="modal-actions">
      <button class="btn" data-ok>أوافق</button>
      <button class="btn ghost" data-no>أرفض</button>
    </div>`, box => {
    box.querySelector('[data-ok]').addEventListener('click', () => { onAction(vid, { type: 'RESPOND_TRADE', tradeId: offer.id, accept: true }); closeModal(); });
    box.querySelector('[data-no]').addEventListener('click', () => { onAction(vid, { type: 'RESPOND_TRADE', tradeId: offer.id, accept: false }); closeModal(); });
  });
}

/** بطاقة الخنجر / صندوق الفلج */
export function flashCard(deck, text) {
  const box = $('#card-flash');
  box.hidden = false;
  box.innerHTML = `
    ${icon(deck === 'chance' ? 'khanjar' : 'falaj')}
    <div class="kind">${deck === 'chance' ? 'بطاقة الخنجر' : 'صندوق الفَلَج'}</div>
    <div class="text">${esc(text)}</div>`;
  clearTimeout(box._t);
  box._t = setTimeout(() => { box.hidden = true; }, 3200);
}

/** نهاية المباراة */
export function openEnd(state, onAgain, onMenu) {
  const winner = playerById(state, state.winner);
  const ranked = state.standings || state.players
    .map(p => ({ id: p.id, name: p.name, worth: p.bankrupt ? 0 : netWorth(state, p.id) }))
    .sort((a, b) => b.worth - a.worth);
  openModal('end', `
    <div class="winner-crown">👑</div>
    <h3>${esc(winner?.name || '')} يفوز!</h3>
    <p class="sub">${state.standings ? 'انتهت المباراة بالنقاط' : 'آخر لاعب صامد بعد إفلاس الجميع'}</p>
    <div class="rows">${ranked.map((r, k) =>
      `<div class="row${k === 0 ? ' hi' : ''}"><span>${num(k + 1)}. ${esc(r.name)}</span><b>${money(r.worth)}</b></div>`).join('')}</div>
    <div class="modal-actions">
      <button class="btn" data-again>مباراة جديدة</button>
      <button class="btn ghost" data-menu>القائمة الرئيسية</button>
    </div>`, box => {
    box.querySelector('[data-again]').addEventListener('click', () => { closeModal(); onAgain(); });
    box.querySelector('[data-menu]').addEventListener('click', () => { closeModal(); onMenu(); });
  });
}

export function openRules() {
  openModal('info-rules', `
    <h3>كيف تُلعب مِلْك عُمان</h3>
    <div class="rows" style="text-align:right">
      <div class="row"><span>الهدف</span><b>أفلِس خصومك وابقَ آخر الصامدين</b></div>
      <div class="row"><span>البداية</span><b>${money(1500)} لكل لاعب، و${money(200)} كلما مررت بالبداية</b></div>
      <div class="row"><span>الشراء</span><b>من يقف على عقار حرّ يشتريه أو يطرحه في مزاد</b></div>
      <div class="row"><span>الإيجار</span><b>يتضاعف إن ملك اللاعب المجموعة كاملة، ويرتفع بالبناء</b></div>
      <div class="row"><span>البناء</span><b>أربعة بيوت طينية ثم قلعة — بالتساوي داخل المجموعة</b></div>
      <div class="row"><span>الموانئ</span><b>${money(25)} للواحد، ويتضاعف مع كل ميناء إضافي</b></div>
      <div class="row"><span>المرافق</span><b>٤× النرد لمرفق واحد، و١٠× لمرفقين</b></div>
      <div class="row"><span>قلعة الجلالي</span><b>ثلاث مزدوجات متتالية تدخلك السجن؛ تخرج بمزدوجة أو بـ${money(50)} أو ببطاقة عفو</b></div>
      <div class="row"><span>الرهن</span><b>نصف الثمن نقدًا، وفكّه يكلّف ١١٠٪ منه</b></div>
      <div class="row"><span>المقايضة</span><b>متاحة في أي وقت بين اللاعبين: عقارات ونقد</b></div>
    </div>
    <div class="modal-actions"><button class="btn ghost" data-close>فهمت</button></div>`, wireClose);
}

function wireClose(box) {
  for (const b of box.querySelectorAll('[data-close]')) b.addEventListener('click', closeModal);
}

/* ═══ التنبيهات ═══ */

export function toast(text, kind = '') {
  const stack = $('#toasts');
  const t = el('div', `toast ${kind}`, esc(text));
  stack.appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; }, 2200);
  setTimeout(() => t.remove(), 2600);
}

/** يفتح/يغلق النوافذ التلقائية حسب مرحلة اللعبة */
export function syncModals(state) {
  if (!state) return;
  const mine = getControlled();
  const vid = viewerId(state);

  if (state.phase === 'ended') return;

  if (state.phase === 'auction') {
    openAuction(state);
    return;
  }
  if (modalKey?.startsWith('auction')) closeModal();

  if (state.phase === 'buy' && vid && currentPlayer(state).id === vid && mine.has(vid)) {
    openBuy(state, vid);
    return;
  }
  if (modalKey?.startsWith('buy-')) closeModal();
}
