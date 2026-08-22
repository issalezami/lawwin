// مولّد عشوائي حتمي (mulberry32) — الحالة رقم واحد يُحفظ داخل حالة اللعبة،
// فتصبح كل رمية نرد قابلة لإعادة الإنتاج والتحقق.

export function nextFloat(state) {
  let t = (state.rng = (state.rng + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const nextInt = (state, n) => Math.floor(nextFloat(state) * n);

export const rollDie = state => nextInt(state, 6) + 1;

/** خلط فيشر–ييتس داخل نفس الحالة العشوائية */
export function shuffle(state, arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = nextInt(state, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const makeSeed = () => (Math.random() * 0xffffffff) >>> 0;
