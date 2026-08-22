// بناء اللوح وتحديثه: الخانات، القطع، النرد.
// الهندسة بوحدات نسبية حتى تتطابق مواقع القطع مع الخانات تمامًا.

import { BOARD, GROUPS, TOKENS } from '../../shared/board.js';
import { icon, CORNER_MEDALLION } from './svg.js';
import { num } from './util.js';

const CORNER = 1.62;
const EDGE = 1;
const TOTAL = 2 * CORNER + 9 * EDGE;      // 12.24
const pct = u => (u / TOTAL) * 100;

/** هندسة الخانة بالوحدات: {x, y, w, h, side} */
export function cellGeometry(i) {
  if (i === 0)  return { x: TOTAL - CORNER, y: TOTAL - CORNER, w: CORNER, h: CORNER, side: 'corner' };
  if (i === 10) return { x: 0, y: TOTAL - CORNER, w: CORNER, h: CORNER, side: 'corner' };
  if (i === 20) return { x: 0, y: 0, w: CORNER, h: CORNER, side: 'corner' };
  if (i === 30) return { x: TOTAL - CORNER, y: 0, w: CORNER, h: CORNER, side: 'corner' };
  if (i < 10)  return { x: TOTAL - CORNER - i * EDGE, y: TOTAL - CORNER, w: EDGE, h: CORNER, side: 'bottom' };
  if (i < 20)  return { x: 0, y: TOTAL - CORNER - (i - 10) * EDGE, w: CORNER, h: EDGE, side: 'left' };
  if (i < 30)  return { x: CORNER + (i - 21) * EDGE, y: 0, w: EDGE, h: CORNER, side: 'top' };
  return { x: TOTAL - CORNER, y: CORNER + (i - 31) * EDGE, w: CORNER, h: EDGE, side: 'right' };
}

/** مركز الخانة بالنسبة المئوية */
export function cellCenter(i) {
  const g = cellGeometry(i);
  return { left: pct(g.x + g.w / 2), top: pct(g.y + g.h / 2) };
}

/** موضع القطعة: مزاح قليلًا نحو داخل اللوح كي لا يحجب اسم الخانة */
export function pawnAnchor(i) {
  const g = cellGeometry(i);
  const cx = g.x + g.w / 2, cy = g.y + g.h / 2;
  const dx = TOTAL / 2 - cx, dy = TOTAL / 2 - cy;
  const len = Math.hypot(dx, dy) || 1;
  const push = 0.26 * Math.min(g.w, g.h);
  return { left: pct(cx + (dx / len) * push), top: pct(cy + (dy / len) * push) };
}

const groupBand = sq => (sq.group ? GROUPS[sq.group].color : null);

/** يبني الأربعين خانة مرة واحدة */
export function buildBoard(face, onCellClick) {
  const frag = document.createDocumentFragment();

  for (const sq of BOARD) {
    const g = cellGeometry(sq.i);
    const el = document.createElement('div');
    el.className = 'cell' + (g.side === 'corner' ? ' corner' : '');
    el.dataset.i = sq.i;
    el.dataset.side = g.side === 'corner' ? cornerSide(sq.i) : g.side;
    el.style.left = pct(g.x) + '%';
    el.style.top = pct(g.y) + '%';
    el.style.width = pct(g.w) + '%';
    el.style.height = pct(g.h) + '%';

    const band = groupBand(sq);
    if (band) el.style.setProperty('--band', band);

    el.innerHTML = `
      ${band ? `<div class="band" data-houses></div>` : ''}
      <div class="inner">
        ${icon(sq.icon)}
        <div class="name">${sq.name}</div>
        ${sq.price ? `<div class="price">${num(sq.price)} ر.ع</div>` : sq.amount ? `<div class="price">${num(sq.amount)} ر.ع</div>` : ''}
      </div>
      <i class="owner-flag" hidden></i>`;

    if (g.side === 'corner') {
      el.insertAdjacentHTML('afterbegin', CORNER_MEDALLION);
      el.querySelector('.medallion').style.cssText += ';inset:19%;';
    }
    el.addEventListener('click', () => onCellClick?.(sq.i));
    frag.appendChild(el);
  }
  face.prepend(frag);
  return face.querySelectorAll('.cell');
}

const cornerSide = i => (i === 0 || i === 10 ? 'bottom' : 'top');

/** تحديث ملكية الخانات ومبانيها */
export function paintCells(face, state, players) {
  const colorOf = pid => {
    const p = players.find(x => x.id === pid);
    return p ? (TOKENS.find(t => t.id === p.token)?.color || '#e6b422') : 'transparent';
  };
  for (const sq of BOARD) {
    const el = face.querySelector(`.cell[data-i="${sq.i}"]`);
    if (!el) continue;
    const st = state.props?.[sq.i];
    const flag = el.querySelector('.owner-flag');
    if (st && st.owner) {
      flag.hidden = false;
      flag.style.setProperty('--owner', colorOf(st.owner));
    } else if (flag) flag.hidden = true;

    el.classList.toggle('mortgaged', !!st?.mortgaged);

    const band = el.querySelector('[data-houses]');
    if (band) {
      const n = st?.houses || 0;
      const want = n === 5 ? '<i class="house-dot fort"></i>' : '<i class="house-dot"></i>'.repeat(n);
      if (band.dataset.n !== String(n)) { band.innerHTML = want; band.dataset.n = String(n); }
    }
  }
}

/** إبراز الخانة التي يقف عليها اللاعب الحالي */
export function highlightCell(face, index) {
  for (const el of face.querySelectorAll('.cell.active')) el.classList.remove('active');
  if (index != null) face.querySelector(`.cell[data-i="${index}"]`)?.classList.add('active');
}

/* ═══ القطع ═══ */

export function syncPawns(layer, state) {
  const seen = new Set();
  state.players.forEach((p, idx) => {
    seen.add(p.id);
    let el = layer.querySelector(`.pawn[data-p="${p.id}"]`);
    if (!el) {
      el = document.createElement('div');
      el.className = 'pawn';
      el.dataset.p = p.id;
      const tok = TOKENS.find(t => t.id === p.token) || TOKENS[0];
      el.style.setProperty('--pc', tok.color);
      el.innerHTML = icon(tokenIcon(tok.id));
      el.title = p.name;
      layer.appendChild(el);
    }
    const c = pawnAnchor(p.pos);
    // إزاحة صغيرة حتى لا تتراكب القطع على خانة واحدة
    const share = state.players.filter(q => q.pos === p.pos && !q.bankrupt);
    const k = Math.max(0, share.findIndex(q => q.id === p.id));
    const spread = share.length > 1 ? 8 : 0;
    const ang = (k / Math.max(1, share.length)) * Math.PI * 2 - Math.PI / 2;
    el.style.left = `calc(${c.left}% + ${(Math.cos(ang) * spread).toFixed(1)}px)`;
    el.style.top = `calc(${c.top}% + ${(Math.sin(ang) * spread).toFixed(1)}px)`;
    el.classList.toggle('turn', state.players[state.turn]?.id === p.id && state.phase !== 'ended');
    el.classList.toggle('jailed', !!p.jail);
    el.classList.toggle('out', !!p.bankrupt);
    el.style.zIndex = 8 + idx;
  });
  for (const el of layer.querySelectorAll('.pawn')) {
    if (!seen.has(el.dataset.p)) el.remove();
  }
}

const TOKEN_ICON = { khanjar: 'khanjar', dallah: 'dallah', ghanjah: 'dhow', falcon: 'falcon', incense: 'incense', camel: 'camel' };
export const tokenIcon = id => TOKEN_ICON[id] || 'khanjar';

export function hopPawn(layer, pid) {
  const el = layer.querySelector(`.pawn[data-p="${pid}"]`);
  if (!el) return;
  el.classList.remove('hopping');
  void el.offsetWidth;
  el.classList.add('hopping');
}

/* ═══ النرد ═══ */

const PIP_LAYOUT = {
  1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8],
};
// دوران يُظهر الوجه المطلوب (الوجه ١ للأمام افتراضيًا)
const FACE_ROT = {
  1: 'rotateX(0deg) rotateY(0deg)',
  2: 'rotateY(-90deg)',
  3: 'rotateY(180deg)',
  4: 'rotateY(90deg)',
  5: 'rotateX(-90deg)',
  6: 'rotateX(90deg)',
};

export function buildDice(tray) {
  tray.innerHTML = '';
  for (let d = 0; d < 2; d++) {
    const die = document.createElement('div');
    die.className = 'die';
    die.innerHTML = [1, 2, 3, 4, 5, 6].map(n => `
      <div class="face f${n}">${Array.from({ length: 9 }, (_, k) =>
        PIP_LAYOUT[n].includes(k) ? '<i class="pip"></i>' : '<i></i>').join('')}</div>`).join('');
    tray.appendChild(die);
  }
}

export function showDice(tray, values, rolling = false) {
  const dice = tray.querySelectorAll('.die');
  dice.forEach((die, k) => {
    if (rolling) { die.classList.add('rolling'); return; }
    die.classList.remove('rolling');
    const v = values?.[k] || 1;
    const spin = k === 0 ? 'rotateZ(12deg)' : 'rotateZ(-9deg)';
    die.style.transform = `${FACE_ROT[v]} ${spin}`;
  });
}

/**
 * يضبط مقياس اللوح ليملأ المساحة المتاحة.
 * الميل والمنظور يغيّران الحجم الظاهر، فنقيس الصندوق المُسقَط فعليًا بدل تقديره.
 */
export function fitBoard(stage, board) {
  const pad = 26;
  const availW = stage.clientWidth - pad;
  const availH = stage.clientHeight - pad;
  if (availW <= 0 || availH <= 0) return;

  // المنظور يجعل الحافة القريبة أكبر من صندوق العنصر، فنقيس اتحاد أركان اللوح فعليًا
  const projected = () => {
    let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
    for (const i of [0, 10, 20, 30]) {
      const box = board.querySelector(`.cell[data-i="${i}"]`)?.getBoundingClientRect();
      if (!box) continue;
      l = Math.min(l, box.left); r = Math.max(r, box.right);
      t = Math.min(t, box.top);  b = Math.max(b, box.bottom);
    }
    return { w: r - l, h: b - t, cy: (t + b) / 2 };
  };

  board.style.transition = 'none';
  let scale = parseFloat(board.style.getPropertyValue('--scale')) || 1;
  // تمريرتان تكفيان لأن العلاقة غير خطية بسبب المنظور
  for (let pass = 0; pass < 2; pass++) {
    const u = projected();
    if (!u.w || !u.h) break;
    const frame = 34 * scale;                    // الإطار الخشبي حول اللوح
    const factor = Math.min((availW - frame) / u.w, (availH - frame) / u.h);
    scale = Math.max(0.28, Math.min(scale * factor, 1.35));
    board.style.setProperty('--scale', scale.toFixed(3));
  }
  // المنظور يزيح الصورة رأسيًا عن مركز الحاوية، فنعيد التوسيط بإزاحة مباشرة
  const stageBox = stage.getBoundingClientRect();
  const shiftNow = parseFloat(board.style.getPropertyValue('--shiftY')) || 0;
  const u = projected();
  const wanted = shiftNow + (stageBox.top + stageBox.height / 2 - u.cy);
  board.style.setProperty('--shiftY', `${wanted.toFixed(1)}px`);

  requestAnimationFrame(() => { board.style.transition = ''; });
  return scale;
}
