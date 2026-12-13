// סכימה והנחיה למודל (משותף לשרת, לדפדפן ולייצוא ידני)
export const SCHEMA = {
  type: 'OBJECT',
  properties: {
    key: { type: 'OBJECT', properties: { flats: { type: 'INTEGER' }, sharps: { type: 'INTEGER' } } },
    time: { type: 'ARRAY', items: { type: 'INTEGER' } },
    tempo: { type: 'INTEGER' },
    voices: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          clef: { type: 'STRING' },
          bars: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                multirest: { type: 'INTEGER' },
                ev: {
                  type: 'ARRAY',
                  items: {
                    type: 'OBJECT',
                    properties: {
                      p: { type: 'STRING', nullable: true },
                      d: { type: 'NUMBER' },
                      l: { type: 'STRING' },
                      tie: { type: 'BOOLEAN' },
                    },
                    required: ['d'],
                  },
                },
              },
              required: ['ev'],
            },
          },
        },
        required: ['bars'],
      },
    },
  },
  required: ['voices'],
};

export function buildPrompt(ctx = {}) {
  const n = ctx.voices || 0;
  const lines = [
    'אתה קורא תווים מקצועי (OMR). בתמונה מערכת אחת (system) מתוך דף תווים מודפס לשירה מקהלתית.',
    n ? `במערכת ${n} חמשות (קולות), מלמעלה למטה. החזר בדיוק ${n} איברים ב-voices, באותו סדר.` : 'החזר איבר אחד ב-voices לכל חמשה, מלמעלה למטה.',
    'החזר JSON בלבד לפי הסכמה. כללים:',
    '- p = שם הצליל באנגלית עם אוקטבה (C4 = דו אמצעי), # או b להגבהה/הנמכה בפועל (כולל מפתח ההרמוניה: אם יש סימני היתק במפתח, הם חלים על כל התווים ויש לכתוב אותם ב-p). מנוחה: p=null.',
    '- d = משך ברבעים: שמינית 0.5, רבע 1, חצי 2, שלם 4, רבע מנוקד 1.5, חצי מנוקד 3, שש-עשרה 0.25.',
    '- l = ההברה מהמילים שמתחת לתו (אם יש), כפי שהיא כתובה (גם בתעתיק לטיני). ' + 'tie=true אם התו קשור לתו הבא.',
    '- מפתח סול = treble, מפתח פא = bass. סול עם 8 מתחת = treble8.',
    '- כל תיבה מופרדת בקו תיבה. סכום ה-d בכל תיבה חייב להיות שווה לאורך התיבה לפי משקל הקטע.',
    '- אם יש תיבות מנוחה מאוחדות (מספר מעל קו עבה) החזר bar אחד עם multirest=מספר התיבות ו-ev ריק.',
    '- אל תדלג על תיבות ואל תמציא תווים. כל קול מחזיר אותו מספר תיבות.',
  ];
  if (ctx.first) lines.push('זו המערכת הראשונה: מלא גם key (מספר bemolim ב-flats או דיאזים ב-sharps לפי המפתח), time (למשל [4,4]) ו-tempo אם כתוב.');
  else {
    if (ctx.time) lines.push(`משקל הקטע: ${ctx.time[0]}/${ctx.time[1]} (אורך תיבה ${ctx.time[0] * 4 / ctx.time[1]} רבעים).`);
    if (ctx.flats || ctx.sharps) lines.push(`סימני היתק במפתח: ${ctx.flats ? ctx.flats + ' במולים' : ctx.sharps + ' דיאזים'}.`);
  }
  if (ctx.first && ctx.time) lines.push(`משקל ידוע: ${ctx.time[0]}/${ctx.time[1]}.`);
  if (ctx.clefs) lines.push('מפתחות לפי סדר החמשות: ' + ctx.clefs.join(', ') + '.');
  if (ctx.feedback) lines.push('ניסיון קודם נכשל בבדיקות: ' + ctx.feedback + ' קרא מחדש בקפידה את התיבות האלה.');
  return lines.join('\n');
}

