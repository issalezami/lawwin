// بطاقتا اللعبة: «بطاقة الخنجر» (الفرص) و«صندوق الفَلَج» (الخزينة).
// كل بطاقة: { id, text, act }
// أنواع act:
//   money      { amount }            نقد موجب أو سالب من البنك وإليه
//   collectEach{ amount }            اقبض من كل لاعب
//   payEach    { amount }            ادفع لكل لاعب
//   move       { to, collectGo }     انتقل إلى مربع
//   back       { steps }             ارجع خطوات
//   nearest    { target, mult }      أقرب ميناء/مرفق مع مضاعف إيجار
//   jail       {}                    إلى السجن مباشرة
//   getOut     {}                    بطاقة خروج من السجن
//   repairs    { perHouse, perHotel }

export const CHANCE = [
  { id: 'ch1',  text: 'انطلق إلى «البداية» واقبض ٢٠٠ ر.ع.',                          act: { kind: 'move', to: 0, collectGo: true } },
  { id: 'ch2',  text: 'اتجه إلى مسقط العاصمة. إن مررت بالبداية فاقبض ٢٠٠ ر.ع.',      act: { kind: 'move', to: 39, collectGo: true } },
  { id: 'ch3',  text: 'اتجه إلى نزوى، بيضة الإسلام.',                                 act: { kind: 'move', to: 29, collectGo: true } },
  { id: 'ch4',  text: 'موسم الخريف في صلالة — اتجه إليها.',                            act: { kind: 'move', to: 37, collectGo: true } },
  { id: 'ch5',  text: 'اتجه إلى ميناء السلطان قابوس.',                                 act: { kind: 'move', to: 5,  collectGo: true } },
  { id: 'ch6',  text: 'شحنتك تنتظر في أقرب ميناء — اذهب إليه وادفع ضعف الإيجار.',      act: { kind: 'nearest', target: 'rail', mult: 2 } },
  { id: 'ch7',  text: 'عطل في الخدمات — اتجه إلى أقرب مرفق وادفع عشرة أضعاف النرد.',   act: { kind: 'nearest', target: 'utility', mult: 10 } },
  { id: 'ch8',  text: 'ضللت الطريق في الوادي — ارجع ثلاث خطوات.',                      act: { kind: 'back', steps: 3 } },
  { id: 'ch9',  text: 'اذهب إلى قلعة الجلالي مباشرة. لا تمرّ بالبداية.',                act: { kind: 'jail' } },
  { id: 'ch10', text: 'عفوٌ سامٍ — احتفظ بهذه البطاقة للخروج من السجن.',                act: { kind: 'getOut' } },
  { id: 'ch11', text: 'صيانة الأفلاج والمزارع: ادفع ٢٥ عن كل بيت و١٠٠ عن كل قلعة.',    act: { kind: 'repairs', perHouse: 25, perHotel: 100 } },
  { id: 'ch12', text: 'بعت محصول اللبان في سوق الحصن — اقبض ١٥٠ ر.ع.',                 act: { kind: 'money', amount: 150 } },
  { id: 'ch13', text: 'مخالفة سرعة على طريق مسقط السريع — ادفع ٢٥ ر.ع.',               act: { kind: 'money', amount: -25 } },
  { id: 'ch14', text: 'فزت في سباق الهجن — اقبض ١٠٠ ر.ع.',                             act: { kind: 'money', amount: 100 } },
  { id: 'ch15', text: 'مساهمة في مجلس القرية — ادفع ٥٠ ر.ع لكل لاعب.',                 act: { kind: 'payEach', amount: 50 } },
  { id: 'ch16', text: 'أرباح مصايد الأسماك — اقبض ٥٠ ر.ع.',                            act: { kind: 'money', amount: 50 } },
];

export const CHEST = [
  { id: 'cb1',  text: 'انطلق إلى «البداية» واقبض ٢٠٠ ر.ع.',                            act: { kind: 'move', to: 0, collectGo: true } },
  { id: 'cb2',  text: 'خطأ في احتساب الرسوم لصالحك — اقبض ٢٠٠ ر.ع.',                    act: { kind: 'money', amount: 200 } },
  { id: 'cb3',  text: 'عائد بيع فضة إبراء — اقبض ١٠٠ ر.ع.',                             act: { kind: 'money', amount: 100 } },
  { id: 'cb4',  text: 'رسوم علاج في مستشفى نزوى — ادفع ١٠٠ ر.ع.',                       act: { kind: 'money', amount: -100 } },
  { id: 'cb5',  text: 'رسوم دراسية — ادفع ٥٠ ر.ع.',                                     act: { kind: 'money', amount: -50 } },
  { id: 'cb6',  text: 'أجرة إرشاد سياحي في وادي شاب — اقبض ٢٥ ر.ع.',                    act: { kind: 'money', amount: 25 } },
  { id: 'cb7',  text: 'عفوٌ سامٍ — احتفظ بهذه البطاقة للخروج من السجن.',                 act: { kind: 'getOut' } },
  { id: 'cb8',  text: 'اذهب إلى قلعة الجلالي مباشرة. لا تمرّ بالبداية.',                 act: { kind: 'jail' } },
  { id: 'cb9',  text: 'العيد الوطني — كل لاعب يهديك ١٠ ر.ع.',                            act: { kind: 'collectEach', amount: 10 } },
  { id: 'cb10', text: 'ورثت مزرعة نخيل في المضيبي — اقبض ١٠٠ ر.ع.',                     act: { kind: 'money', amount: 100 } },
  { id: 'cb11', text: 'تعويض تأمين على قارب صيد — اقبض ٢٠ ر.ع.',                        act: { kind: 'money', amount: 20 } },
  { id: 'cb12', text: 'جائزة مهرجان مسقط — اقبض ١٠ ر.ع.',                               act: { kind: 'money', amount: 10 } },
  { id: 'cb13', text: 'ترميم البيوت الطينية: ادفع ٤٠ عن كل بيت و١١٥ عن كل قلعة.',        act: { kind: 'repairs', perHouse: 40, perHotel: 115 } },
  { id: 'cb14', text: 'ضريبة أرباح تجارية — ادفع ١٥٠ ر.ع.',                             act: { kind: 'money', amount: -150 } },
  { id: 'cb15', text: 'بعت خشب سفينة قديمة في صور — اقبض ٥٠ ر.ع.',                      act: { kind: 'money', amount: 50 } },
  { id: 'cb16', text: 'زكاة المال — ادفع ٧٥ ر.ع.',                                       act: { kind: 'money', amount: -75 } },
];

export const CARD_BY_ID = {};
for (const c of [...CHANCE, ...CHEST]) CARD_BY_ID[c.id] = c;

export const DECK_NAME = { chance: 'بطاقة الخنجر', chest: 'صندوق الفَلَج' };
