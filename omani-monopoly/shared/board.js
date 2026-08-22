// لوح «مِلْك عُمان» — أربعون مربعًا بمدن ومعالم عمانية.
// جداول الإيجار مبنية على سلّم مونوبولي الكلاسيكي، والعملة ريال عماني.

export const CURRENCY = 'ر.ع';
export const START_CASH = 1500;
export const GO_SALARY = 200;
export const JAIL_INDEX = 10;
export const GO_TO_JAIL_INDEX = 30;
export const JAIL_FINE = 50;
export const MAX_HOUSES = 32;
export const MAX_HOTELS = 12;

// مجموعات الألوان: الاسم العربي واللون المعروض على الشريط
export const GROUPS = {
  sand:    { name: 'رمال الوسطى',   color: '#8c6239', dark: '#5c3f22' },
  turq:    { name: 'شرقية الرمال',  color: '#3fb8c4', dark: '#1e7c86' },
  violet:  { name: 'ساحل الباطنة',  color: '#8e6bd6', dark: '#5b3fa0' },
  amber:   { name: 'جبال الحجر',    color: '#f0932b', dark: '#a75f11' },
  crimson: { name: 'سواحل الشرقية', color: '#d63447', dark: '#8e1c2b' },
  gold:    { name: 'قلاع الداخلية', color: '#e6b422', dark: '#9a7508' },
  green:   { name: 'شمال عُمان',    color: '#2e9e5b', dark: '#146336' },
  royal:   { name: 'حواضر السلطنة', color: '#1f3fa8', dark: '#0e2166' },
};

/**
 * أنواع المربعات:
 * go | prop | rail | utility | chance | chest | tax | jail | parking | gotojail
 * rent لمربعات prop: [بدون بناء, بيت, بيتان, ٣ بيوت, ٤ بيوت, قلعة]
 */
export const BOARD = [
  { i: 0,  type: 'go',       name: 'البداية',              sub: 'اقبض ٢٠٠ ر.ع كلما مررت',      icon: 'sun' },
  { i: 1,  type: 'prop',     name: 'مَحُوت',               sub: 'محمية الوسطى',                 icon: 'dune',    group: 'sand',    price: 60,  house: 50,  rent: [2, 10, 30, 90, 160, 250] },
  { i: 2,  type: 'chest',    name: 'صندوق الفَلَج',        sub: 'اسحب بطاقة',                   icon: 'falaj' },
  { i: 3,  type: 'prop',     name: 'الجازر',               sub: 'بوابة الصحراء',                icon: 'dune',    group: 'sand',    price: 60,  house: 50,  rent: [4, 20, 60, 180, 320, 450] },
  { i: 4,  type: 'tax',      name: 'رسوم بلدية',           sub: 'ادفع ٢٠٠ ر.ع',                 icon: 'seal',    amount: 200 },
  { i: 5,  type: 'rail',     name: 'ميناء السلطان قابوس',  sub: 'مطرح',                         icon: 'dhow',    price: 200 },
  { i: 6,  type: 'prop',     name: 'إبراء',                sub: 'سوق الفضة',                    icon: 'souq',    group: 'turq',    price: 100, house: 50,  rent: [6, 30, 90, 270, 400, 550] },
  { i: 7,  type: 'chance',   name: 'بطاقة الخنجر',         sub: 'اسحب بطاقة',                   icon: 'khanjar' },
  { i: 8,  type: 'prop',     name: 'بِدِيّة',              sub: 'رمال الشرقية',                 icon: 'souq',    group: 'turq',    price: 100, house: 50,  rent: [6, 30, 90, 270, 400, 550] },
  { i: 9,  type: 'prop',     name: 'المضيبي',              sub: 'واحة النخيل',                  icon: 'palm',    group: 'turq',    price: 120, house: 50,  rent: [8, 40, 100, 300, 450, 600] },
  { i: 10, type: 'jail',     name: 'قلعة الجلالي',         sub: 'السجن — أو زيارة فقط',          icon: 'fort' },
  { i: 11, type: 'prop',     name: 'السويق',               sub: 'خيل ومزارع',                   icon: 'palm',    group: 'violet',  price: 140, house: 100, rent: [10, 50, 150, 450, 625, 750] },
  { i: 12, type: 'utility',  name: 'شبكة كهرباء عُمان',    sub: 'مرفق عام',                      icon: 'bolt',    price: 150 },
  { i: 13, type: 'prop',     name: 'الخابورة',             sub: 'صيد وبحر',                     icon: 'fish',    group: 'violet',  price: 140, house: 100, rent: [10, 50, 150, 450, 625, 750] },
  { i: 14, type: 'prop',     name: 'صُحَم',                sub: 'شاطئ الباطنة',                 icon: 'fish',    group: 'violet',  price: 160, house: 100, rent: [12, 60, 180, 500, 700, 900] },
  { i: 15, type: 'rail',     name: 'ميناء صُحار',          sub: 'الباطنة شمال',                 icon: 'dhow',    price: 200 },
  { i: 16, type: 'prop',     name: 'نخل',                  sub: 'عين الثوارة',                  icon: 'spring',  group: 'amber',   price: 180, house: 100, rent: [14, 70, 200, 550, 750, 950] },
  { i: 17, type: 'chest',    name: 'صندوق الفَلَج',        sub: 'اسحب بطاقة',                   icon: 'falaj' },
  { i: 18, type: 'prop',     name: 'العوابي',              sub: 'وادي بني خروص',                icon: 'spring',  group: 'amber',   price: 180, house: 100, rent: [14, 70, 200, 550, 750, 950] },
  { i: 19, type: 'prop',     name: 'الرستاق',              sub: 'الحصن والحمّام',               icon: 'fort',    group: 'amber',   price: 200, house: 100, rent: [16, 80, 220, 600, 800, 1000] },
  { i: 20, type: 'parking',  name: 'مخيّم رمال الشرقية',   sub: 'استراحة — لا شيء يحدث',        icon: 'tent' },
  { i: 21, type: 'prop',     name: 'رأس الحد',             sub: 'محمية السلاحف',                icon: 'turtle',  group: 'crimson', price: 220, house: 150, rent: [18, 90, 250, 700, 875, 1050] },
  { i: 22, type: 'chance',   name: 'بطاقة الخنجر',         sub: 'اسحب بطاقة',                   icon: 'khanjar' },
  { i: 23, type: 'prop',     name: 'الأشخرة',              sub: 'ساحل الصيادين',                icon: 'turtle',  group: 'crimson', price: 220, house: 150, rent: [18, 90, 250, 700, 875, 1050] },
  { i: 24, type: 'prop',     name: 'صُور',                 sub: 'صناعة السفن',                  icon: 'dhow',    group: 'crimson', price: 240, house: 150, rent: [20, 100, 300, 750, 925, 1100] },
  { i: 25, type: 'rail',     name: 'ميناء الدقم',          sub: 'الوسطى',                       icon: 'dhow',    price: 200 },
  { i: 26, type: 'prop',     name: 'الحمراء',              sub: 'بيت الصفاة',                   icon: 'house',   group: 'gold',    price: 260, house: 150, rent: [22, 110, 330, 800, 975, 1150] },
  { i: 27, type: 'prop',     name: 'بهلاء',                sub: 'القلعة والفخّار',              icon: 'pottery', group: 'gold',    price: 260, house: 150, rent: [22, 110, 330, 800, 975, 1150] },
  { i: 28, type: 'utility',  name: 'أفلاج عُمان',          sub: 'مرفق المياه',                   icon: 'water',   price: 150 },
  { i: 29, type: 'prop',     name: 'نزوى',                 sub: 'بيضة الإسلام',                 icon: 'fort',    group: 'gold',    price: 280, house: 150, rent: [24, 120, 360, 850, 1025, 1200] },
  { i: 30, type: 'gotojail', name: 'اذهب إلى السجن',       sub: 'إلى قلعة الجلالي مباشرة',       icon: 'cuffs' },
  { i: 31, type: 'prop',     name: 'البُريمي',             sub: 'حدود وأسواق',                  icon: 'souq',    group: 'green',   price: 300, house: 200, rent: [26, 130, 390, 900, 1100, 1275] },
  { i: 32, type: 'prop',     name: 'خَصَب',                sub: 'فيوردات مسندم',                icon: 'cliff',   group: 'green',   price: 300, house: 200, rent: [26, 130, 390, 900, 1100, 1275] },
  { i: 33, type: 'chest',    name: 'صندوق الفَلَج',        sub: 'اسحب بطاقة',                   icon: 'falaj' },
  { i: 34, type: 'prop',     name: 'صُحار',                sub: 'ميناء التاريخ',                icon: 'cliff',   group: 'green',   price: 320, house: 200, rent: [28, 150, 450, 1000, 1200, 1400] },
  { i: 35, type: 'rail',     name: 'مطار مسقط الدولي',     sub: 'البوابة الجوية',               icon: 'plane',   price: 200 },
  { i: 36, type: 'chance',   name: 'بطاقة الخنجر',         sub: 'اسحب بطاقة',                   icon: 'khanjar' },
  { i: 37, type: 'prop',     name: 'صلالة',                sub: 'الخريف واللبان',               icon: 'incense', group: 'royal',   price: 350, house: 200, rent: [35, 175, 500, 1100, 1300, 1500] },
  { i: 38, type: 'tax',      name: 'ضريبة القيمة المضافة', sub: 'ادفع ١٠٠ ر.ع',                 icon: 'seal',    amount: 100 },
  { i: 39, type: 'prop',     name: 'مسقط',                 sub: 'العاصمة',                      icon: 'mosque',  group: 'royal',   price: 400, house: 200, rent: [50, 200, 600, 1400, 1700, 2000] },
];

export const RAIL_RENT = [25, 50, 100, 200];      // حسب عدد الموانئ المملوكة
export const UTILITY_MULT = [4, 10];              // مرفق واحد ×٤، مرفقان ×١٠

// خرائط مساعدة تُحسب مرة واحدة
export const GROUP_MEMBERS = {};
for (const sq of BOARD) {
  if (sq.type === 'prop') (GROUP_MEMBERS[sq.group] ||= []).push(sq.i);
}
export const RAIL_INDEXES = BOARD.filter(s => s.type === 'rail').map(s => s.i);
export const UTILITY_INDEXES = BOARD.filter(s => s.type === 'utility').map(s => s.i);
export const OWNABLE = BOARD.filter(s => ['prop', 'rail', 'utility'].includes(s.type)).map(s => s.i);

export const square = i => BOARD[i];
export const isOwnable = i => ['prop', 'rail', 'utility'].includes(BOARD[i].type);
export const mortgageValue = i => Math.floor(BOARD[i].price / 2);
export const unmortgageCost = i => Math.ceil(mortgageValue(i) * 1.1);

// قطع اللاعبين
export const TOKENS = [
  { id: 'khanjar', name: 'الخنجر',   color: '#e8c24a' },
  { id: 'dallah',  name: 'الدلّة',   color: '#c9683a' },
  { id: 'ghanjah', name: 'الغنجة',   color: '#3f8fbf' },
  { id: 'falcon',  name: 'الصقر',    color: '#8b6a4f' },
  { id: 'incense', name: 'المبخرة',  color: '#7d5ab8' },
  { id: 'camel',   name: 'الجمل',    color: '#d9a441' },
];
