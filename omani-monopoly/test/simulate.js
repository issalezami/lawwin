// اختبار المحرك: مئات المباريات بوت-ضد-بوت مع تأكيد الثوابت بعد كل إجراء.
// التشغيل:  node test/simulate.js [عدد المباريات]

import { createGame, applyAction, activePlayers, playerById, netWorth } from '../shared/engine.js';
import { botAction } from '../shared/ai.js';
import { OWNABLE, MAX_HOUSES, MAX_HOTELS, TOKENS, square, GROUP_MEMBERS } from '../shared/board.js';

const GAMES = Number(process.argv[2] || 500);
const MAX_STEPS = 20000;
const LEVELS = ['easy', 'normal', 'hard'];

function checkInvariants(state, label) {
  let houses = 0, hotels = 0;
  for (const i of OWNABLE) {
    const st = state.props[i];
    const sq = square(i);
    if (st.houses < 0 || st.houses > 5) throw new Error(`${label}: عدد بيوت غير صالح في ${sq.name}`);
    if (st.houses > 0 && sq.type !== 'prop') throw new Error(`${label}: بناء على مربع غير قابل للبناء`);
    if (st.houses > 0 && st.mortgaged) throw new Error(`${label}: عقار مرهون وعليه بناء`);
    if (st.houses === 5) hotels++; else houses += st.houses;
    if (st.owner && !playerById(state, st.owner)) throw new Error(`${label}: مالك غير موجود`);
    if (st.owner && playerById(state, st.owner).bankrupt) throw new Error(`${label}: مفلس يملك عقارًا`);
    if (st.houses > 0) {
      const min = Math.min(...GROUP_MEMBERS[sq.group].map(j => state.props[j].houses));
      if (st.houses - min > 1) throw new Error(`${label}: خرق قاعدة البناء المتساوي في ${sq.name}`);
    }
  }
  if (houses + state.bank.houses !== MAX_HOUSES) throw new Error(`${label}: مجموع البيوت ${houses}+${state.bank.houses}`);
  if (hotels + state.bank.hotels !== MAX_HOTELS) throw new Error(`${label}: مجموع القلاع ${hotels}+${state.bank.hotels}`);
  for (const p of state.players) {
    if (p.cash < 0) throw new Error(`${label}: رصيد سالب لدى ${p.name} (${p.cash})`);
    if (p.pos < 0 || p.pos > 39) throw new Error(`${label}: موقع غير صالح ${p.pos}`);
    if (p.getOut < 0) throw new Error(`${label}: بطاقات خروج سالبة`);
    if (p.bankrupt && (p.cash !== 0 || p.getOut !== 0)) throw new Error(`${label}: مفلس يحتفظ بأصول`);
  }
}

let totalSteps = 0, totalTurns = 0, unfinished = 0, bankruptcies = 0;
const winnersByLevel = { easy: 0, normal: 0, hard: 0 };
const t0 = Date.now();

for (let g = 0; g < GAMES; g++) {
  const nPlayers = 2 + (g % 3);            // ٢ إلى ٤ لاعبين
  const seats = Array.from({ length: nPlayers }, (_, k) => ({
    id: `p${k}`,
    name: `بوت ${k + 1}`,
    token: TOKENS[k].id,
    isBot: true,
    botLevel: LEVELS[(g + k) % LEVELS.length],
  }));
  // ثلث المباريات بحدّ جولات (وضع «المباراة القصيرة») ويجب أن تنتهي كلها
  const capped = g % 3 === 0;
  let state = createGame({ seats, seed: (g * 2654435761) >>> 0, maxTurns: capped ? 150 : 0 });
  let steps = 0, stuck = 0, lastSig = '';

  while (state.phase !== 'ended' && steps < MAX_STEPS) {
    let acted = false;
    for (const p of activePlayers(state)) {
      const action = botAction(state, p.id);
      if (!action) continue;
      const res = applyAction(state, p.id, action);
      if (res.error) throw new Error(`مباراة ${g}: رُفض ${action.type} من ${p.id}: ${res.error}`);
      state = res.state;
      steps++;
      acted = true;
      checkInvariants(state, `مباراة ${g} خطوة ${steps} (${action.type})`);
      if (state.phase === 'ended') break;
    }
    if (!acted) throw new Error(`مباراة ${g}: لا يوجد إجراء متاح لأي لاعب (المرحلة ${state.phase})`);

    const sig = `${state.turnCount}|${state.phase}|${state.players.map(p => p.cash).join(',')}`;
    if (sig === lastSig) { if (++stuck > 500) throw new Error(`مباراة ${g}: الحالة متجمدة عند ${state.phase}`); }
    else { stuck = 0; lastSig = sig; }
  }

  totalSteps += steps;
  totalTurns += state.turnCount;
  bankruptcies += state.players.filter(p => p.bankrupt).length;
  if (state.phase !== 'ended') {
    if (capped) throw new Error(`مباراة ${g}: مباراة محدودة الجولات لم تنتهِ`);
    unfinished++;
  } else {
    const w = playerById(state, state.winner);
    winnersByLevel[w.botLevel]++;
    if (!capped && activePlayers(state).length !== 1) throw new Error(`مباراة ${g}: انتهت بأكثر من ناجٍ`);
    if (netWorth(state, w.id) <= 0) throw new Error(`مباراة ${g}: الفائز بلا ثروة`);
  }
}

const secs = ((Date.now() - t0) / 1000).toFixed(1);
console.log(`✔ ${GAMES} مباراة في ${secs}s`);
console.log(`  متوسط الأدوار: ${(totalTurns / GAMES).toFixed(1)} — متوسط الإجراءات: ${(totalSteps / GAMES).toFixed(0)}`);
console.log(`  إفلاسات: ${bankruptcies} — مباريات لم تنتهِ ضمن الحد: ${unfinished}`);
console.log(`  الفائزون حسب المستوى:`, winnersByLevel);

if (unfinished > GAMES * 0.05) {
  console.error(`✘ نسبة المباريات غير المنتهية مرتفعة (${unfinished}/${GAMES})`);
  process.exit(1);
}
console.log('✔ كل الثوابت سليمة');
