// يبني نسخة «ملف واحد» من اللعبة: كل الـ CSS والـ JS مضمّنان داخل HTML واحد
// يُفتح بالنقر المزدوج (file://) بلا خادم ولا إنترنت — للّعب المحلي والتجربة.
//
//   npm run build   →   dist/omani-monopoly.html

import { build } from 'esbuild';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'dist');
const OUT_FILE = path.join(OUT_DIR, 'omani-monopoly.html');
const CSS_FILES = ['theme.css', 'board.css', 'ui.css'];

/** يمنع إغلاق وسم <script> مبكرًا لو ورد النص داخل سلسلة نصية */
const safe = code => code.replace(/<\/script/gi, '<\\/script');

const bundle = await build({
  entryPoints: [path.join(ROOT, 'public/js/main.js')],
  bundle: true,
  format: 'iife',              // كل الوحدات في نطاق واحد — لا استيرادات وقت التشغيل
  target: ['es2020'],
  charset: 'utf8',
  legalComments: 'none',
  define: { __STANDALONE__: 'true' },
  write: false,
});
const js = bundle.outputFiles[0].text;

const css = (await Promise.all(
  CSS_FILES.map(async name => {
    const body = await fs.readFile(path.join(ROOT, 'public/css', name), 'utf8');
    return `/* ── ${name} ── */\n${body}`;
  }),
)).join('\n');

let html = await fs.readFile(path.join(ROOT, 'public/index.html'), 'utf8');

// ملاحظة: كل الاستبدالات بدوالّ لا بسلاسل نصية — لأن String.replace يفسّر
// «$$» و«$&» داخل نص البديل، وهو ما يفسد شيفرة JS (مثل الدالة المساعدة $$).
const inject = (source, pattern, payload) => source.replace(pattern, () => payload);

// استبدل وسوم الأنماط الثلاثة بوسم <style> واحد
html = html.replace(/^.*<link rel="stylesheet" href="css\/(?:board|ui)\.css">\n/gm, '');
html = inject(html, /<link rel="stylesheet" href="css\/theme\.css">/, `<style>\n${css}\n</style>`);

// استبدل وسم الوحدة بالسكربت المُجمَّع
const inlineJs = safe(js);
html = inject(html, /<script type="module" src="js\/main\.js"><\/script>/, `<script>\n${inlineJs}\n</script>`);

html = inject(html, '<title>', '<!-- نسخة مستقلة مُولَّدة بـ npm run build — لا تُحرَّر يدويًا -->\n<title>');

for (const leftover of ['<link rel="stylesheet"', 'type="module"']) {
  if (html.includes(leftover)) throw new Error(`بقي مرجع خارجي في المخرج: ${leftover}`);
}
// تأكّد أن الشيفرة دخلت حرفيًا بلا أي تشويه
if (!html.includes(inlineJs)) throw new Error('تغيّرت شيفرة الحزمة أثناء الإدراج');
if (!html.includes(css)) throw new Error('تغيّرت الأنماط أثناء الإدراج');

await fs.mkdir(OUT_DIR, { recursive: true });
await fs.writeFile(OUT_FILE, html, 'utf8');

const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(0);
console.log(`✔ ${path.relative(ROOT, OUT_FILE)} — ${kb} ك.ب، ملف واحد بلا اعتماديات خارجية`);
