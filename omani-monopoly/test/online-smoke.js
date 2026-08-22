// اختبار الخادم: يشغّل الخادم فعليًا، يوصل عميلين، ينشئ غرفة، يبدأ مباراة،
// ويتحقق من تزامن الحالة ومن رفض الإجراءات غير الشرعية وإعادة الاتصال.

import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 8099;
const URL = `ws://127.0.0.1:${PORT}/ws`;
const checks = [];
const ok = (label, cond) => { checks.push({ label, cond: !!cond }); if (!cond) console.error(`  ✘ ${label}`); };

const proc = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], {
  env: { ...process.env, PORT: String(PORT) },
  stdio: ['ignore', 'pipe', 'inherit'],
});
const bye = code => { proc.kill('SIGTERM'); process.exit(code); };

/** عميل بسيط يجمع الرسائل ويتيح انتظار نوع معيّن */
function client(name) {
  const ws = new WebSocket(URL);
  const inbox = [];
  const waiters = [];
  ws.on('message', raw => {
    const msg = JSON.parse(raw.toString());
    inbox.push(msg);
    for (let i = waiters.length - 1; i >= 0; i--) {
      if (waiters[i].match(msg)) { waiters[i].resolve(msg); waiters.splice(i, 1); }
    }
  });
  const api = {
    ws, name, inbox,
    send: m => ws.send(JSON.stringify(m)),
    open: () => new Promise(res => (ws.readyState === 1 ? res() : ws.once('open', res))),
    wait: (match, ms = 4000) => new Promise((resolve, reject) => {
      const hit = inbox.find(match);
      if (hit) return resolve(hit);
      const w = { match, resolve };
      waiters.push(w);
      setTimeout(() => reject(new Error(`${name}: انتهت المهلة بانتظار رسالة`)), ms);
    }),
    last: t => [...inbox].reverse().find(m => m.t === t),
    close: () => ws.close(),
  };
  return api;
}

const wait = ms => new Promise(r => setTimeout(r, ms));

try {
  await new Promise((res, rej) => {
    proc.stdout.on('data', d => String(d).includes('يعمل على') && res());
    setTimeout(() => rej(new Error('لم يبدأ الخادم في الوقت المتوقع')), 8000);
  });

  /* ١) إنشاء غرفة وانضمام لاعب ثانٍ */
  const host = client('المضيف');
  await host.open();
  host.send({ t: 'create', name: 'سالم', options: { maxTurns: 40 } });
  const joined = await host.wait(m => m.t === 'joined');
  ok('المضيف حصل على رمز غرفة', /^[A-Z0-9]{6}$/.test(joined.roomId));
  const roomId = joined.roomId;

  const guest = client('الضيف');
  await guest.open();
  guest.send({ t: 'join', roomId, name: 'خالد' });
  const guestJoined = await guest.wait(m => m.t === 'joined');
  ok('الضيف انضم بنفس الرمز', guestJoined.roomId === roomId);
  await host.wait(m => m.t === 'sync' && m.room.seats.length === 2);
  ok('المضيف يرى مقعدين', host.last('sync').room.seats.length === 2);

  /* ٢) صلاحيات المضيف */
  guest.send({ t: 'addBot', level: 'hard' });
  const denied = await guest.wait(m => m.t === 'error');
  ok('الضيف مُنع من إضافة بوت', /المضيف/.test(denied.message));

  host.send({ t: 'addBot', level: 'hard', name: 'بوت الحجر' });
  await host.wait(m => m.t === 'sync' && m.room.seats.length === 3);
  ok('المضيف أضاف بوتًا', host.last('sync').room.seats.filter(s => s.isBot).length === 1);

  /* ٣) بدء المباراة */
  host.send({ t: 'start' });
  await host.wait(m => m.t === 'sync' && m.state);
  await guest.wait(m => m.t === 'sync' && m.state);
  const hs = host.last('sync'), gs = guest.last('sync');
  ok('اللعبة بدأت عند الطرفين', !!hs.state && !!gs.state);
  ok('الحالة متطابقة عند الطرفين', JSON.stringify(hs.state.props) === JSON.stringify(gs.state.props)
    && hs.state.turn === gs.state.turn);
  ok('كل لاعب يرى مقعده هو', hs.you !== gs.you);
  ok('الرصيد الابتدائي ١٥٠٠', hs.state.players.every(p => p.cash === 1500));

  /* ٤) رفض إجراء من غير صاحب الدور */
  const turnSeat = hs.state.players[hs.state.turn].id;
  const wrong = turnSeat === hs.you ? guest : host;
  wrong.send({ t: 'action', action: { type: 'ROLL' } });
  const rejected = await wrong.wait(m => m.t === 'error');
  ok('رُفض الرمي من غير صاحب الدور', !!rejected.message);

  /* ٥) دورة لعب حقيقية: رمي النرد حتى يتحرك اللاعب */
  const owner = turnSeat === hs.you ? host : guest;
  owner.send({ t: 'action', action: { type: 'ROLL' } });
  const afterRoll = await owner.wait(m => m.t === 'sync' && m.events?.some(e => e.type === 'dice'));
  const dice = afterRoll.events.find(e => e.type === 'dice').dice;
  ok('النرد ضمن ١–٦', dice.every(d => d >= 1 && d <= 6));
  const me = afterRoll.state.players.find(p => p.id === turnSeat);
  ok('اللاعب تحرّك أو دخل السجن', me.pos !== 0 || me.jail);
  ok('الحدث وصل للطرف الآخر أيضًا', !!(turnSeat === hs.you ? guest : host).last('sync').events?.length);

  /* ٦) الشراء عند الوقوف على عقار حر */
  if (afterRoll.state.phase === 'buy') {
    const idx = afterRoll.state.pendingBuy;
    owner.send({ t: 'action', action: { type: 'BUY' } });
    const bought = await owner.wait(m => m.t === 'sync' && m.events?.some(e => e.type === 'buy'));
    ok('تمّ الشراء وسُجّلت الملكية', bought.state.props[idx].owner === turnSeat);
    ok('خُصم الثمن من الرصيد', bought.state.players.find(p => p.id === turnSeat).cash < 1500);
  } else {
    ok('لا عقار للشراء في هذه الرمية (تخطٍّ مقبول)', true);
  }

  /* ٧) البوت يلعب دوره تلقائيًا */
  const before = host.last('sync').state.turnCount;
  const botSeat = host.last('sync').room.seats.find(s => s.isBot).id;
  owner.send({ t: 'action', action: { type: 'END_TURN' } });
  await wait(2500);
  const later = host.last('sync').state;
  ok('اللعبة تقدّمت بعد إنهاء الدور', later.turnCount > before || later.turn !== hs.state.turn);
  ok('البوت مسجَّل لاعبًا', later.players.some(p => p.id === botSeat && p.isBot));

  /* ٨) إعادة الاتصال بعد انقطاع */
  guest.close();
  await wait(400);
  const back = client('الضيف-عائد');
  await back.open();
  back.send({ t: 'rejoin', roomId, seatId: guestJoined.seatId, secret: guestJoined.secret });
  const rejoined = await back.wait(m => m.t === 'joined');
  ok('نجحت إعادة الاتصال بنفس المقعد', rejoined.seatId === guestJoined.seatId);
  const synced = await back.wait(m => m.t === 'sync' && m.state);
  ok('استعاد الحالة كاملة', synced.state.players.length === 3);

  /* ٩) سرّ خاطئ يُرفض */
  const impostor = client('دخيل');
  await impostor.open();
  impostor.send({ t: 'rejoin', roomId, seatId: guestJoined.seatId, secret: 'ffff' });
  const impostorErr = await impostor.wait(m => m.t === 'error');
  ok('رُفضت إعادة الاتصال بسرّ خاطئ', /تعذّر/.test(impostorErr.message));

  /* ١٠) رمز غرفة غير موجود */
  impostor.send({ t: 'join', roomId: 'ZZZZZZ', name: 'أحد' });
  const noRoom = await impostor.wait(m => m.t === 'error' && /غرفة/.test(m.message));
  ok('رمز غير موجود يُرفض', !!noRoom);

  host.close(); back.close(); impostor.close();
} catch (e) {
  console.error('✘ فشل الاختبار:', e.message);
  bye(1);
}

const failed = checks.filter(c => !c.cond);
console.log(`✔ اختبار الخادم: ${checks.length - failed.length}/${checks.length} تحقّق`);
for (const c of checks) console.log(`   ${c.cond ? '✔' : '✘'} ${c.label}`);
bye(failed.length ? 1 : 0);
