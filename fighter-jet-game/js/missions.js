// The campaign. Each mission is a list of phases that are flown in order.
// rings: [x, height, z] · ships: [kind, x, z, heading]
const launch = { type: 'launch' };
const land = { type: 'land' };
const air = (fighters, bombers = 0, extra) => ({ type: 'air', fighters, bombers, ...extra });
const ships = (list) => ({ type: 'ships', list });
const rings = (spots) => ({ type: 'rings', spots });

export const MISSIONS = [
  { id: 'n1', icon: '🛫', name: 'שיגור ראשון', theme: 'day', par: 60,
    text: 'לחצו "שיגור" כדי להמריא מהנושאת בקטפולטה, ואז טוסו דרך 6 הטבעות.',
    phases: [launch, rings([[-8, 90, -420], [120, 120, -720], [430, 150, -760], [620, 130, -480], [540, 100, -120], [300, 90, 120]])] },
  { id: 'n2', icon: '⚓', name: 'נחיתה על נושאת', theme: 'day', par: 45,
    text: 'הגלגלים והוו כבר למטה. שמרו את הכדור הכתום בין האורות הירוקים, מהירות בירוק, ותפסו כבל.',
    phases: [land] },
  { id: 'n3', icon: '🎯', name: 'אימון ירי', theme: 'day', par: 80,
    text: '4 מזל"טי אימון כתומים. הם לא יורים. החזיקו אותם בכוונת עד לנעילה ושגרו טיל, או השתמשו בתותח.',
    phases: [launch, air(4, 0, { passive: true })] },
  { id: 'n4', icon: '⚔️', name: 'קרב אוויר ראשון', theme: 'sunset', par: 90,
    text: 'שני מטוסי אויב מתקרבים. כשמופיעה אזהרת טיל, לחצו "נורים" ופנו בחדות!',
    phases: [launch, air(2)] },
  { id: 'n5', icon: '🚤', name: 'סירות תקיפה', theme: 'overcast', par: 100,
    text: '3 סירות מהירות מתקרבות לצי. תקפו אותן בטילים ובתותח.',
    phases: [launch, ships([['boat', -250, -900, 0.4], ['boat', 100, -1100, 0], ['boat', 420, -850, -0.5]])] },
  { id: 'n6', icon: '🛡️', name: 'יירוט מפציצים', theme: 'day', par: 120,
    text: '3 מפציצים בדרך לנושאת! הפילו אותם לפני שיגיעו. יש להם ליווי.',
    phases: [launch, air(2, 3)] },
  { id: 'n7', icon: '🚢', name: 'המשחתת', theme: 'overcast', par: 170,
    text: 'משחתת אויב עם אש נ"מ ושתי סירות. אל תטוסו ישר זמן רב! בסוף נוחתים על הנושאת.',
    phases: [launch, ships([['destroyer', 0, -1200, 0.9], ['boat', -320, -950, 0.3], ['boat', 330, -1000, -0.4]]), land] },
  { id: 'n8', icon: '🏔️', name: 'טיסה בפיורדים', theme: 'snow', par: 90,
    text: 'טיסה נמוכה ומהירה בין ההרים המושלגים. 8 טבעות, ואסור לגעת בקרקע.',
    phases: [launch, rings([[-450, 60, -650], [-850, 60, -750], [-830, 60, -1150], [-600, 60, -1450], [-200, 60, -1520], [100, 60, -1800], [220, 60, -1500], [150, 60, -1000]])] },
  { id: 'n9', icon: '🦅', name: 'קרב אסים', theme: 'sunset', par: 130,
    text: '5 מטוסי אויב. שמרו על מהירות, ואל תתנו להם להגיע מאחור.',
    phases: [launch, air(5)] },
  { id: 'n10', icon: '🌙', name: 'נחיתת לילה', theme: 'night', par: 50,
    text: 'המבחן הקשה של טייסי הצי: נחיתה בחושך. סמכו על המכשירים ועל קצין הנחיתה.',
    phases: [land] },
  { id: 'n11', icon: '🌊', name: 'הגנת הצי', theme: 'overcast', par: 240,
    text: 'שני גלי תקיפה על הנושאת. אחרי שתנצחו, נוחתים.',
    phases: [launch, air(3, 2), air(4, 0), land] },
  { id: 'n12', icon: '🏆', name: 'המבצע הגדול', theme: 'night', par: 330,
    text: 'הספינה הראשית של האויב, שתי משחתות ומטוסים שמגינים עליהן. בסוף: נחיתת לילה.',
    phases: [launch, air(3), ships([['flagship', 0, -1400, 1.2], ['destroyer', -450, -1150, 0.8], ['destroyer', 460, -1200, -0.7]]), land] },
];

export const EXTRA = {
  free: { id: 'free', icon: '🌤️', name: 'טיסה חופשית', theme: 'day', text: 'טוסו כמה שרוצים, ותרגלו נחיתות על הנושאת.', phases: [launch, { type: 'free' }] },
  dogfight: { id: 'dogfight', icon: '⚔️', name: 'קרב אוויר אינסופי', theme: 'sunset', text: 'גל אחרי גל של מטוסי אויב. כמה תפילו?', endless: true, phases: [launch, air(2)] },
  shipstrike: { id: 'shipstrike', icon: '🚢', name: 'ציד ספינות', theme: 'day', text: 'ציי אויב מגיעים בזה אחר זה. כמה תטביעו?', endless: true,
    phases: [launch, ships([['boat', -200, -950, 0.3], ['destroyer', 150, -1200, -0.6]])] },
};
