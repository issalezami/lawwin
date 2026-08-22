// نقوش متجهية أصلية بطابع عماني — تُحقن مباشرة في DOM (لا صور خارجية).
// كل أيقونة مرسومة داخل مربع 24×24 وتَرِث اللون من currentColor.

const P = {
  sun: '<circle cx="12" cy="12" r="4.4"/><g stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 2.6v2.6M12 18.8v2.6M2.6 12h2.6M18.8 12h2.6M5.4 5.4l1.8 1.8M16.8 16.8l1.8 1.8M18.6 5.4l-1.8 1.8M7.2 16.8l-1.8 1.8"/></g>',

  // خنجر عماني: نصل منحنٍ ومقبض وحزام
  khanjar: '<path d="M12 2.2c1.5 1.6 2.3 3.2 2.3 4.6 0 1.2-.5 2-1 2.6h-2.6c-.5-.6-1-1.4-1-2.6 0-1.4.8-3 2.3-4.6z"/><rect x="9.6" y="9.8" width="4.8" height="2.1" rx=".7"/><path d="M10.2 12.4h3.6c1.9 2.1 2.9 4.3 2.9 6.4 0 1.6-.9 2.8-2.4 3.3.7-1.5.9-3 .5-4.4-.4-1.5-1.4-2.9-3-4.2-1.5 1.3-2.5 2.7-2.9 4.2-.4 1.4-.2 2.9.5 4.4-1.5-.5-2.4-1.7-2.4-3.3 0-2.1 1-4.3 2.9-6.4z"/>',

  // برج قلعة بشرفات
  fort: '<path d="M4 21V9h2V7h2v2h2V6.4h4V9h2V7h2v2h2v12z"/><rect x="10.4" y="14" width="3.2" height="7" fill="#0000" stroke="currentColor" stroke-width="1.3"/><path d="M7.2 11.4h2v2.4h-2zM14.8 11.4h2v2.4h-2z" fill="#0000" stroke="currentColor" stroke-width="1.1"/>',

  // سفينة غنجة بشراع مثلث
  dhow: '<path d="M12.6 3.2 19 15.2h-6.4zM11.4 6.6v8.6H6.2z"/><path d="M2.6 17.2h18.8c-.9 2.6-3.4 4-7.4 4h-4c-4 0-6.5-1.4-7.4-4z"/>',

  // نخلة
  palm: '<path d="M11.2 12.6h1.9c.5 3 1.3 5.9 2.5 8.6h-2.2c-1-2.6-1.7-5.4-2.2-8.6z"/><path d="M12 4.4c2.6 0 4.6 1.3 6 3.8-1.6-1.2-3.2-1.5-4.8-.9 2.4.7 4 2.3 4.8 4.9-1.8-1.9-3.7-2.7-5.6-2.4 1.9 1.3 3 3.1 3.4 5.4-1.4-2.2-2.7-3.4-3.8-3.6-1.1.2-2.4 1.4-3.8 3.6.4-2.3 1.5-4.1 3.4-5.4-1.9-.3-3.8.5-5.6 2.4.8-2.6 2.4-4.2 4.8-4.9-1.6-.6-3.2-.3-4.8.9 1.4-2.5 3.4-3.8 6-3.8z"/>',

  // مبخرة لبان بدخان
  incense: '<path d="M7.4 13h9.2l-1 6.4a1.6 1.6 0 0 1-1.6 1.4h-4a1.6 1.6 0 0 1-1.6-1.4z"/><rect x="6.4" y="10.8" width="11.2" height="2" rx=".8"/><path d="M12 9.4c-1.6-1.2-1.6-2.4 0-3.6-1.8.6-2.4 2-1 3.6z" opacity=".85"/><path d="M14.8 9.2c-1.2-1.4-.9-2.6.8-3.6-2 .2-2.9 1.6-1.8 3.6z" opacity=".6"/>',

  // قبة ومئذنة
  mosque: '<path d="M12 3.6c2.2 1.8 3.4 3.7 3.4 5.6 0 1.2-.4 2.2-1.2 3H9.8c-.8-.8-1.2-1.8-1.2-3 0-1.9 1.2-3.8 3.4-5.6z"/><path d="M5 21v-7.2c0-.9.5-1.4 1.4-1.4h11.2c.9 0 1.4.5 1.4 1.4V21z"/><rect x="2.6" y="8.6" width="1.9" height="12.4" rx=".7"/><rect x="19.5" y="8.6" width="1.9" height="12.4" rx=".7"/><path d="M10.6 21v-3.4a1.4 1.4 0 0 1 2.8 0V21z" fill="#0000" stroke="currentColor" stroke-width="1.2"/>',

  // كثبان رملية
  dune: '<path d="M2 18c2.6-3.4 4.8-5.1 6.6-5.1 1.9 0 3.4 1.2 4.6 3.5 1-1.5 2.1-2.2 3.2-2.2 1.4 0 3 1.3 5.6 3.8z"/><path d="M2 20h20v1.4H2z" opacity=".55"/>',

  // فَلَج: قناة ماء متدرّجة
  falaj: '<path d="M3 8h18v2.6H3zM5.4 12.4h13.2V15H5.4zM8 16.8h8v2.6H8z" opacity=".95"/><path d="M4 5.4c1.8 1 3.6 1 5.4 0s3.6-1 5.4 0 3.6 1 5.2 0" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',

  // قطرة ماء
  water: '<path d="M12 2.8c3.4 4.2 5.2 7.4 5.2 9.8a5.2 5.2 0 0 1-10.4 0c0-2.4 1.8-5.6 5.2-9.8z"/>',

  // صاعقة كهرباء
  bolt: '<path d="M13.6 2.4 5.8 13.4h4.8L9.8 21.6 18.4 10h-5.2z"/>',

  // سوق: مظلات وأقواس
  souq: '<path d="M3 10.4c1.2-3 3.6-4.6 7.2-4.6h3.6c3.6 0 6 1.6 7.2 4.6z"/><rect x="4.6" y="11.8" width="14.8" height="9.2" rx="1.2" fill="#0000" stroke="currentColor" stroke-width="1.4"/><path d="M9 21v-4.2a3 3 0 0 1 6 0V21z"/>',

  // سمكة
  fish: '<path d="M3.4 12c3-3.6 6-5.4 9-5.4 2.6 0 4.8 1.3 6.6 3.8l2.6-2.2v7.6l-2.6-2.2c-1.8 2.5-4 3.8-6.6 3.8-3 0-6-1.8-9-5.4z"/><circle cx="9" cy="10.6" r="1.1" fill="#0000" stroke="currentColor" stroke-width="1.1"/>',

  // سلحفاة
  turtle: '<path d="M4.6 15.4c0-4 3.3-6.6 7.4-6.6s7.4 2.6 7.4 6.6z"/><path d="M12 8.8V15.4M7.6 10.6l1.8 4.8M16.4 10.6l-1.8 4.8" stroke="#0000" stroke-width="1"/><circle cx="20.4" cy="12.4" r="1.9"/><path d="M5.6 16.8h2.2v2.6H5.6zM16.2 16.8h2.2v2.6h-2.2z"/>',

  // جبل وجُرف
  cliff: '<path d="M2 19.6 9 7.2l4 6.6 2.6-3.8 6.4 9.6z"/><path d="M9 7.2 6.4 11.6h5.2z" opacity=".5"/>',

  // جرّة فخار
  pottery: '<path d="M9.4 4.6h5.2v2.2H9.4z"/><path d="M12 6.8c3.6 1.6 5.4 4.1 5.4 7.5 0 3.6-1.8 5.7-5.4 6.3-3.6-.6-5.4-2.7-5.4-6.3 0-3.4 1.8-5.9 5.4-7.5z"/><path d="M7.4 13.4h9.2" fill="none" stroke="#0000" stroke-width="1.2"/>',

  // بيت طيني
  house: '<path d="M12 3.6 21.4 11H18v10H6V11H2.6z"/><rect x="10.2" y="14.4" width="3.6" height="6.6" fill="#0000" stroke="currentColor" stroke-width="1.2"/>',

  // خيمة
  tent: '<path d="M12 3.6 22 20.4H2z"/><path d="M12 8.6 16.4 20.4h-8.8z" fill="#0000" stroke="currentColor" stroke-width="1.3"/>',

  // طائرة
  plane: '<path d="M21.2 12.4 14 13.8l-2.6 6.8H9.6l1-6.4-4.4.9-1.2 2.3H3.4l1.1-3.6-1.1-3.6h1.6l1.2 2.3 4.4.9-1-6.4h1.8L14 10.2z"/>',

  // أصفاد (اذهب إلى السجن)
  cuffs: '<circle cx="7" cy="15.4" r="4.6" fill="#0000" stroke="currentColor" stroke-width="2.2"/><circle cx="17" cy="15.4" r="4.6" fill="#0000" stroke="currentColor" stroke-width="2.2"/><path d="M9.4 8.2h5.2v3.4H9.4z"/>',

  // ختم رسمي (ضرائب)
  seal: '<circle cx="12" cy="12" r="7.6" fill="#0000" stroke="currentColor" stroke-width="2"/><path d="M12 6.6l1.7 3.6 3.9.5-2.9 2.7.8 3.9-3.5-2-3.5 2 .8-3.9-2.9-2.7 3.9-.5z"/>',

  // جمل
  camel: '<path d="M4.4 16.6c0-2 .7-3.4 2-4.2.8-2 2.2-3 4.2-3 1.4 0 2.5.5 3.3 1.5.9-1 2-1.5 3.3-1.5 2.1 0 3.4 1.1 4 3.3l1.4 1.1-1.6.5.3 2.3h-1.8l-.5-2h-2.2l-.6 4.6h-1.9l.5-4.6h-3.9l-.6 4.6H8.4l.5-4.6H6.6l-.5 2H4.3z"/><path d="M18.6 8.4c.7-1.4 1.6-2 2.7-1.8-.5.9-.6 1.8-.3 2.6z"/>',

  // دلّة قهوة
  dallah: '<path d="M8 8.6h6.4c2.6 0 4 1.7 4 5 0 3.6-1.3 6-4 7.2H9.4C7 19.6 6 17.2 6 13.8c0-2.5.7-4.2 2-5.2z"/><path d="M14.4 10.4c2.4.3 3.6 1.5 3.6 3.6s-1.2 3.3-3.6 3.6" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 8.6 6.6 5.4l3.8 1.5z"/><rect x="9.6" y="3.4" width="3.2" height="1.8" rx=".7"/>',

  // صقر
  falcon: '<path d="M12 4.6c1.9 0 3.2 1.1 3.9 3.2l4.5 2.4-4 .6 1.6 3.4-3.4-1.4-.8 8.6h-3.6l-.8-8.6-3.4 1.4L7.6 10.8l-4-.6L8.1 7.8C8.8 5.7 10.1 4.6 12 4.6z"/>',

  // نرد
  dice: '<rect x="3.4" y="3.4" width="17.2" height="17.2" rx="3.4" fill="#0000" stroke="currentColor" stroke-width="2"/><circle cx="8.4" cy="8.4" r="1.7"/><circle cx="15.6" cy="15.6" r="1.7"/><circle cx="12" cy="12" r="1.7"/>',
};

/** إطار زخرفي عماني للزوايا — نجمة ثمانية داخل قوس */
export const CORNER_MEDALLION = `
<svg viewBox="0 0 120 120" aria-hidden="true" class="medallion">
  <defs>
    <linearGradient id="medGold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fff3c4"/><stop offset=".45" stop-color="#e6b422"/>
      <stop offset=".7" stop-color="#a97a12"/><stop offset="1" stop-color="#f6d365"/>
    </linearGradient>
  </defs>
  <g fill="none" stroke="url(#medGold)" stroke-width="2.2">
    <circle cx="60" cy="60" r="46"/>
    <circle cx="60" cy="60" r="38" stroke-width="1.1"/>
    <path d="M60 14 74 32 96 34 92 56 106 74 88 84 82 106 60 98 38 106 32 84 14 74 28 56 24 34 46 32z"/>
    <path d="M60 30 78 42 78 78 60 90 42 78 42 42z" stroke-width="1.3"/>
  </g>
</svg>`;

/** شريط زخرفي متكرر يُستخدم خلفيةً للإطار */
export const BAND_PATTERN = `
<svg viewBox="0 0 64 16" preserveAspectRatio="none" aria-hidden="true">
  <g fill="none" stroke="rgba(246,211,101,.42)" stroke-width="1.2">
    <path d="M0 8 8 2l8 6-8 6zM16 8l8-6 8 6-8 6zM32 8l8-6 8 6-8 6zM48 8l8-6 8 6-8 6z"/>
  </g>
</svg>`;

/** يعيد نص SVG لأيقونة باسمها */
export function icon(name, cls = '') {
  const body = P[name] || P.house;
  return `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">${body}</svg>`;
}

export const hasIcon = name => Object.prototype.hasOwnProperty.call(P, name);
export const ICON_NAMES = Object.keys(P);
