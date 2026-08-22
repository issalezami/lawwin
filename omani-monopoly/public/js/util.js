// أدوات صغيرة مشتركة بين وحدات الواجهة.

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/** أرقام عربية-هندية كما تُكتب في عُمان */
export const num = n => String(n ?? '').replace(/\d/g, d => AR_DIGITS[+d]);

/** مبلغ بالريال العماني */
export const money = n => `${num(n)} ر.ع`;

export const el = (tag, cls, html) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (html != null) node.innerHTML = html;
  return node;
};

export const $ = sel => document.querySelector(sel);
export const $$ = sel => [...document.querySelectorAll(sel)];

export const sleep = ms => new Promise(r => setTimeout(r, ms));

/** نص آمن داخل HTML */
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const storage = {
  get(key, fallback) {
    try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); }
    catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* وضع خاص */ }
  },
};
