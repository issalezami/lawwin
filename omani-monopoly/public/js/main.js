// نقطة الدخول: ربط الشاشات بالجلسة (محلية أو أونلاين) وتشغيل الأنيميشن والصوت.

import { TOKENS, square } from '../../shared/board.js';
import { playerById, currentPlayer } from '../../shared/engine.js';
import {
  buildBoard, buildDice, showDice, syncPawns, paintCells, highlightCell,
  fitBoard, hopPawn, pawnAnchor, tokenIcon,
} from './render.js';
import {
  initUI, showScreen, renderPlayers, renderActions, renderLog, resetLog, renderAssets,
  syncModals, openDeed, openRules, openEnd, closeModal, toast, flashCard, popMoney,
} from './ui.js';
import { createLocalSession } from './local.js';
import { createNetSession } from './net.js';
import { icon, CORNER_MEDALLION } from './svg.js';
import { num, money, esc, el, $, $$, sleep, storage } from './util.js';
import * as audio from './audio.js';
import { initFx, coinBurst, confetti, centerOf, clearFx } from './fx.js';

/* ═══ الحالة العامة للتطبيق ═══ */

// النسخة المستقلة (ملف HTML واحد) لا خادم لها، فيُخفى مسار اللعب أونلاين.
// esbuild يستبدل هذا المعرّف بـ true عند البناء؛ وفي النسخة المخدومة يبقى غير معرَّف.
const STANDALONE = typeof __STANDALONE__ !== 'undefined' && __STANDALONE__;

let session = null;
let state = null;
let localSeats = defaultSeats();
let netStatus = 'offline';
let anim = Promise.resolve();

const board = $('#board');
const face = $('#board-face');
const pawnLayer = $('#pawn-layer');

/* ═══ التهيئة ═══ */

function boot() {
  window.__audio = audio;        // للتشخيص من الكونسول
  buildBoard(face, i => openDeed(state || { props: {}, players: [] }, i));
  $('#center-art').innerHTML = CORNER_MEDALLION + icon('khanjar');
  $('#title-deco').innerHTML = CORNER_MEDALLION;
  buildDice($('#dice-tray'));
  showDice($('#dice-tray'), [1, 1]);
  initFx($('#fx'));

  initUI({
    onAction: (pid, action) => { audio.play('click'); session?.act(pid, action); },
    getControlled: () => session?.controlled || new Set(),
  });

  wireMenus();
  wireGameChrome();
  refreshSoundButtons();
  renderLocalSeats();
  // كل تغيّر في حجم المسرح (دوران الجهاز، فتح لوحة، تبديل المنظور) يعيد ضبط المقياس
  const stage = $('#stage');
  let fitTimer = null;
  const refit = () => { clearTimeout(fitTimer); fitTimer = setTimeout(() => fitBoard(stage, board), 60); };
  if ('ResizeObserver' in window) new ResizeObserver(refit).observe(stage);
  addEventListener('resize', refit);
  addEventListener('orientationchange', refit);
  fitBoard(stage, board);

  if (STANDALONE) {
    $('#btn-play-online').hidden = true;
    $('#game-sub').textContent = 'نسخة تجريبية بملف واحد — العب ضد الكمبيوتر أو مرّر الجهاز بين اللاعبين';
    return;
  }

  // جلسة أونلاين سابقة في نفس التبويب: أعد الاتصال تلقائيًا بعد تحديث الصفحة
  let ident = null;
  try { ident = JSON.parse(sessionStorage.getItem('mo.ident') || 'null'); } catch { /* تجاهل */ }
  if (ident?.roomId) {
    toast('جارٍ استعادة جلستك…');
    startNet(() => {});      // العميل يرسل rejoin تلقائيًا عند فتح الاتصال
    return;
  }

  // رابط دعوة يحمل رمز الغرفة
  const invite = new URLSearchParams(location.search).get('room');
  if (invite) {
    showScreen('screen-online');
    $('#room-code').value = invite.toUpperCase();
  }
}

function defaultSeats() {
  return [
    { id: 'p0', name: 'أنت', token: 'khanjar', isBot: false, botLevel: 'normal' },
    { id: 'p1', name: 'سالم', token: 'dallah', isBot: true, botLevel: 'normal' },
    { id: 'p2', name: 'مريم', token: 'ghanjah', isBot: true, botLevel: 'easy' },
  ];
}

/* ═══ القوائم ═══ */

function wireMenus() {
  $('#btn-play-local').onclick = () => { audio.play('click'); showScreen('screen-local'); };
  $('#btn-play-online').onclick = () => { audio.play('click'); showScreen('screen-online'); };
  $('#btn-rules').onclick = () => openRules();
  $('#btn-rules-2').onclick = () => openRules();
  for (const b of $$('[data-back]')) b.onclick = () => { leaveRoom(false); showScreen('screen-title'); };

  $('#btn-music').onclick = () => { audio.toggleMusic(); refreshSoundButtons(); };
  $('#btn-sfx').onclick = () => { audio.toggleSfx(); audio.play('click'); refreshSoundButtons(); };
  $('#btn-music-2').onclick = () => { audio.toggleMusic(); refreshSoundButtons(); };
  $('#btn-sfx-2').onclick = () => { audio.toggleSfx(); audio.play('click'); refreshSoundButtons(); };

  $('#btn-add-seat').onclick = () => {
    if (localSeats.length >= 6) return toast('الحد الأقصى ستة لاعبين', 'bad');
    const used = new Set(localSeats.map(s => s.token));
    const tok = TOKENS.find(t => !used.has(t.id)) || TOKENS[0];
    localSeats.push({
      id: `p${localSeats.length}`, name: `لاعب ${num(localSeats.length + 1)}`,
      token: tok.id, isBot: true, botLevel: 'normal',
    });
    renderLocalSeats();
  };
  $('#btn-start-local').onclick = startLocal;

  $('#btn-create-room').onclick = () => {
    const name = $('#host-name').value.trim() || 'المضيف';
    startNet(net => net.create(name, { maxTurns: +$('#host-length').value || 0 }));
  };
  $('#btn-join-room').onclick = () => {
    const code = $('#room-code').value.trim().toUpperCase();
    if (code.length !== 6) return toast('رمز الغرفة ستة حروف', 'bad');
    const name = $('#guest-name').value.trim() || 'لاعب';
    startNet(net => net.join(code, name));
  };
  $('#btn-leave-room').onclick = () => { leaveRoom(true); showScreen('screen-title'); };
  $('#btn-start-online').onclick = () => session?.start?.();
  $('#btn-copy-code').onclick = async () => {
    const url = `${location.origin}${location.pathname}?room=${$('#lobby-code').textContent.trim()}`;
    try { await navigator.clipboard.writeText(url); toast('نُسخ رابط الدعوة', 'good'); }
    catch { toast(url); }
  };
  for (const b of $$('[data-bot]')) b.onclick = () => session?.addBot?.(b.dataset.bot);
}

function refreshSoundButtons() {
  for (const id of ['#btn-music', '#btn-music-2']) $(id).setAttribute('aria-pressed', String(audio.isMusicOn()));
  for (const id of ['#btn-sfx', '#btn-sfx-2']) $(id).setAttribute('aria-pressed', String(audio.isSfxOn()));
}

function wireGameChrome() {
  $('#btn-quit').onclick = () => {
    if (!confirm('مغادرة المباراة الحالية؟')) return;
    endSession();
    showScreen('screen-title');
  };
  $('#btn-tilt').onclick = () => {
    board.classList.toggle('flat');
    storage.set('mo.flat', board.classList.contains('flat'));
    setTimeout(() => fitBoard($('#stage'), board), 580);
  };
  if (storage.get('mo.flat', false)) board.classList.add('flat');

  for (const tab of $$('.tab')) {
    tab.onclick = () => {
      for (const t of $$('.tab')) t.classList.toggle('active', t === tab);
      for (const p of $$('.tab-panel')) p.classList.toggle('active', p.id === `panel-${tab.dataset.tab}`);
    };
  }
  $('#chat-form').onsubmit = e => {
    e.preventDefault();
    const input = $('#chat-input');
    const text = input.value.trim();
    if (text) session?.chat?.(text);
    input.value = '';
  };
}

/* ═══ إعداد اللعب المحلي ═══ */

function renderLocalSeats() {
  const box = $('#local-seats');
  box.innerHTML = '';
  localSeats.forEach((seat, k) => {
    const tok = TOKENS.find(t => t.id === seat.token) || TOKENS[0];
    const row = el('div', 'seat-row');
    row.style.setProperty('--pc', tok.color);
    row.innerHTML = `
      <button class="seat-token" title="غيّر القطعة">${icon(tokenIcon(seat.token))}</button>
      <input type="text" maxlength="16" value="${esc(seat.name)}">
      <select>
        <option value="human">إنسان</option>
        <option value="easy">آلي — سهل</option>
        <option value="normal">آلي — متوسط</option>
        <option value="hard">آلي — صعب</option>
      </select>
      ${k > 1 ? '<button class="seat-remove" title="حذف">✕</button>' : '<span></span>'}`;

    row.querySelector('select').value = seat.isBot ? seat.botLevel : 'human';
    row.querySelector('select').onchange = e => {
      const v = e.target.value;
      seat.isBot = v !== 'human';
      if (seat.isBot) seat.botLevel = v;
    };
    row.querySelector('input').oninput = e => { seat.name = e.target.value; };
    row.querySelector('.seat-token').onclick = () => {
      const used = new Set(localSeats.map(s => s.token));
      const free = TOKENS.filter(t => !used.has(t.id) || t.id === seat.token);
      const idx = free.findIndex(t => t.id === seat.token);
      seat.token = free[(idx + 1) % free.length].id;
      renderLocalSeats();
    };
    row.querySelector('.seat-remove')?.addEventListener('click', () => {
      localSeats.splice(k, 1);
      renderLocalSeats();
    });
    box.appendChild(row);
  });
}

function startLocal() {
  audio.ensureAudio();
  if (localSeats.length < 2) return toast('يلزم لاعبان على الأقل', 'bad');
  endSession();
  const seats = localSeats.map((s, k) => ({ ...s, id: `p${k}`, name: s.name.trim() || `لاعب ${k + 1}` }));
  session = createLocalSession({
    seats,
    maxTurns: +$('#local-length').value || 0,
    onSync: handleSync,
    onError: msg => { toast(msg, 'bad'); audio.play('error'); },
  });
  enterGame();
}

/* ═══ أونلاين ═══ */

function startNet(action) {
  audio.ensureAudio();
  endSession();
  const net = createNetSession({
    onSync: handleSync,
    onRoom: renderLobby,
    onError: msg => { toast(msg, 'bad'); audio.play('error'); },
    onChat: (from, text) => {
      $('#tab-chat').hidden = false;
      const li = el('li', '', `<b>${esc(from)}:</b> ${esc(text)}`);
      $('#chat-log').appendChild(li);
      $('#chat-log').parentElement.scrollTop = 1e9;
    },
    onKicked: () => { toast('أُخرجت من الغرفة', 'bad'); endSession(); showScreen('screen-title'); },
    onStatus: s => {
      netStatus = s;
      if (s === 'offline') toast('انقطع الاتصال — تجري إعادة المحاولة…', 'bad');
    },
  });
  session = net;
  action(net);
}

function renderLobby(room, you) {
  if (!room) return;
  if (room.started) return;
  showScreen('screen-lobby');
  $('#lobby-code').textContent = room.id;
  const isHost = room.hostId === you;
  $('#lobby-host-tools').hidden = !isHost;
  $('#btn-start-online').hidden = !isHost;
  $('#btn-start-online').disabled = room.seats.length < 2;
  $('#lobby-hint').textContent = isHost
    ? (room.seats.length < 2 ? 'أضف لاعبًا آليًا أو انتظر انضمام صديق.' : 'جاهز — اضغط «ابدأ المباراة».')
    : 'بانتظار أن يبدأ المضيف المباراة…';

  const box = $('#lobby-seats');
  box.innerHTML = '';
  for (const seat of room.seats) {
    const tok = TOKENS.find(t => t.id === seat.token) || TOKENS[0];
    const row = el('div', `seat-row${seat.id === room.hostId ? ' host-seat' : ''}`);
    row.style.setProperty('--pc', tok.color);
    row.innerHTML = `
      <span class="seat-token">${icon(tokenIcon(seat.token))}</span>
      <span class="pname">${esc(seat.name)} ${seat.id === you ? '<span class="seat-badge">أنت</span>' : ''}
        ${seat.isBot ? `<span class="seat-badge">آلي ${({ easy: 'سهل', normal: 'متوسط', hard: 'صعب' })[seat.botLevel] || ''}</span>` : ''}
        ${seat.id === room.hostId ? '<span class="seat-badge">المضيف</span>' : ''}</span>
      <span class="who">${seat.connected ? 'متصل' : 'منقطع'}</span>
      ${isHost && seat.id !== room.hostId ? '<button class="seat-remove">✕</button>' : '<span></span>'}`;
    row.querySelector('.seat-remove')?.addEventListener('click', () => session?.kick?.(seat.id));
    box.appendChild(row);
  }
}

function leaveRoom(hard) {
  if (session?.kind === 'net') { if (hard) session.forget(); session.stop(); session = null; }
}

function endSession() {
  session?.stop?.();
  session = null;
  state = null;
  clearFx();
  closeModal();
}

/* ═══ دخول شاشة اللعب ═══ */

function enterGame() {
  resetLog();
  $('#chat-log').innerHTML = '';
  $('#tab-chat').hidden = session?.kind !== 'net';
  showScreen('screen-game');
  audio.setMood('play');
  if (audio.isMusicOn()) audio.startMusic('play');
  requestAnimationFrame(() => fitBoard($('#stage'), board));
}

/* ═══ استقبال الحالة ═══ */

function handleSync(next, events = [], meta = {}) {
  const first = !state || next.turnCount < state.turnCount || events.some(e => e.type === 'gameStart');
  state = next;
  window.__state = next;                 // تستخدمها نافذة الإدارة لإعادة الرسم
  if ($('#screen-game').classList.contains('show') === false) enterGame();

  paintCells(face, state, state.players);
  renderPlayers(state);
  renderLog(state);
  renderAssets(state);
  updateBanner();

  if (first) { syncPawns(pawnLayer, state); showDice($('#dice-tray'), state.dice || [1, 1]); }

  queueEvents(events);
}

function updateBanner() {
  const banner = $('#turn-banner');
  if (!state) return;
  if (state.phase === 'ended') { banner.textContent = 'انتهت المباراة'; return; }
  const p = currentPlayer(state);
  const mine = session?.controlled || new Set();
  const debt = state.debts?.[0];
  if (debt) {
    const d = playerById(state, debt.pid);
    banner.textContent = `${d.name} عليه ${money(debt.amount)} — تدبير أو إفلاس`;
  } else if (state.phase === 'auction') {
    banner.textContent = `مزاد على ${square(state.auction.index).name}`;
  } else {
    banner.textContent = mine.has(p.id) ? `دورك يا ${p.name}` : `دور ${p.name}${p.isBot ? ' (آلي)' : ''}`;
  }
  $('#center-sub').textContent = state.phase === 'roll' ? 'ارمِ النرد'
    : state.phase === 'buy' ? 'عقار معروض'
    : state.phase === 'auction' ? 'مزاد جارٍ'
    : state.phase === 'ended' ? 'انتهت' : 'أكمل دورك';
}

/* ═══ طابور الأنيميشن ═══ */

function queueEvents(events) {
  // أثناء الأنيميشن نُجمّد شريط الإجراءات حتى لا يُنقَر إجراء لم يعد صالحًا
  if (events.length) $('#action-bar').classList.add('busy');
  anim = anim.then(() => runEvents(events)).catch(() => {});
}

async function runEvents(events) {
  for (const ev of events) {
    switch (ev.type) {
      case 'dice': {
        showDice($('#dice-tray'), null, true);
        audio.play('dice');
        await sleep(520);
        showDice($('#dice-tray'), ev.dice);
        await sleep(140);
        break;
      }
      case 'move': {
        await animateMove(ev);
        break;
      }
      case 'land':
        highlightCell(face, ev.index);
        break;
      case 'money': {
        popMoney(ev.pid, ev.delta);
        if (ev.delta > 0) {
          audio.play('coin');
          const card = document.querySelector(`.pcard[data-p="${ev.pid}"]`);
          const c = centerOf(card);
          coinBurst(c.x, c.y, Math.min(18, 6 + Math.floor(ev.delta / 60)));
        }
        break;
      }
      case 'rent':
        audio.play('rent');
        break;
      case 'buy':
        audio.play('buy');
        paintCells(face, state, state.players);
        break;
      case 'build':
        audio.play('build');
        paintCells(face, state, state.players);
        break;
      case 'card':
        audio.play('card');
        flashCard(ev.deck, ev.text);
        await sleep(900);
        break;
      case 'jail':
        audio.play('jail');
        break;
      case 'auctionStart':
        toast(`مزاد على ${square(ev.index).name}`);
        break;
      case 'auctionEnd':
        if (ev.winner) toast(`${playerById(state, ev.winner)?.name} فاز بالمزاد بـ ${money(ev.amount)}`, 'good');
        break;
      case 'bankrupt':
        audio.play('bankrupt');
        toast(`${playerById(state, ev.pid)?.name} أفلس!`, 'bad');
        await sleep(500);
        break;
      case 'tradeResult':
        if (ev.accepted) toast('تمت المقايضة', 'good');
        break;
      case 'win':
        audio.play('win');
        confetti(150);
        setTimeout(() => confetti(90), 700);
        await sleep(600);
        break;
    }
  }

  $('#action-bar').classList.remove('busy');
  if (!state) return;
  syncPawns(pawnLayer, state);
  paintCells(face, state, state.players);
  renderPlayers(state);
  renderActions(state);
  renderAssets(state);
  updateBanner();
  syncModals(state);

  if (state.phase === 'ended') {
    openEnd(state, () => (session?.kind === 'net' ? showScreen('screen-title') : startLocal()), () => {
      endSession();
      showScreen('screen-title');
    });
  }
}

/** حركة القطعة خانةً خانة */
async function animateMove(ev) {
  const el = pawnLayer.querySelector(`.pawn[data-p="${ev.pid}"]`);
  if (!el) return;
  const place = idx => {
    const c = pawnAnchor(idx);
    el.style.left = `${c.left}%`;
    el.style.top = `${c.top}%`;
  };
  if (ev.direct || ev.to === ev.from) { place(ev.to); await sleep(240); return; }

  let steps = (ev.to - ev.from + 40) % 40;
  if (steps > 12) { place(ev.to); await sleep(280); return; }   // قفزات البطاقات
  let cur = ev.from;
  for (let s = 0; s < steps; s++) {
    cur = (cur + 1) % 40;
    place(cur);
    hopPawn(pawnLayer, ev.pid);
    audio.play('step');
    await sleep(115);
  }
}

boot();
