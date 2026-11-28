/* Canned result for the built-in FICTIONAL sample case, so the whole flow can be
 * tried without an API key. It is NOT a real analysis of whatever you type. */
const SAMPLE_MARKER = 'קוצר נשימה מתגבר';

function demoResult(dictation, reports) {
  const all = dictation + ' ' + reports.map((r) => r.text).join(' ');
  if (!all.includes(SAMPLE_MARKER)) {
    return {
      fields: [], contradictions: [],
      missing_questions: ['מצב DEMO: בלי מפתח API המערכת יודעת למלא רק את המקרה הפיקטיבי המובנה (כפתור "טען מקרה לדוגמה"). הגדר ANTHROPIC_API_KEY למילוי אמיתי.'],
    };
  }
  const D = 'dictation', R = 'report', S = 'suggestion';
  return {
    fields: [
      { id: 'sex_age', value: 'בן 74', source: D, verify: false },
      { id: 'family_status', value: 'נשוי', source: D, verify: false },
      { id: 'residence', value: 'בבית, עם בת הזוג', source: D, verify: false },
      { id: 'functional_status', value: 'עצמאי בתפקוד', source: D, verify: false },
      { id: 'background', value: 'יתר לחץ דם; אי ספיקת לב (EF 40% באקו הקודם)', source: D, verify: false },
      { id: 'baseline_treatment', value: 'ראמיפריל, פורוסמיד, ביסופרולול', source: D, verify: true },
      { id: 'allergies', value: 'ללא רגישות ידועה לתרופות', source: D, verify: false },
      { id: 'surgeries', value: 'כריתת כיס מרה לפני כ-10 שנים', source: D, verify: false },
      { id: 'current_illness', value: 'קוצר נשימה מתגבר במאמץ, אורתופניאה ובצקות בשוקיים. ללא כאבי חזה, ללא חום.', source: D, verify: false },
      { id: 'onset', value: 'כשבוע', source: D, verify: false },
      { id: 'med_compliance', value: 'לא נטל פורוסמיד בימים האחרונים', source: D, verify: false },
      { id: 'er_vitals', value: 'לא הוזנו', source: D, verify: true },
      { id: 'labs', value: 'Hb 12.1, WBC 9.8, Cr 1.4 (בסיס 1.1), Na 133, K 4.9, NT-proBNP 4200, hs-Troponin 18 ng/L, HbA1c 8.1%, CRP 12', source: R, verify: true },
      { id: 'ecg', value: 'קצב סינוס 95/דקה, LBBB ידוע, ללא שינויי ST חדשים', source: D, verify: false },
      { id: 'other_imaging', value: 'אקו (לפני כ-8 חודשים): EF 40%, היפוקינזיה גלובלית, MR קל, הרחבת פרוזדור שמאל', source: R, verify: true },
      { id: 'ward_vitals', value: 'לחץ דם 150/90, דופק 98, סטורציה 92% באוויר חדר', source: D, verify: true },
      { id: 'ward_exam', value: 'רטלים דו-צדדיים בבסיסי הריאות, בצקות 2+ בשוקיים, JVP מורם', source: D, verify: false },
      { id: 'history_details', value: 'אי ספיקת לב עם EF 40%; יל"ד. אין סוכרת לפי המטופל – ראה סתירה.', source: D, verify: true },
      { id: 'chronic_meds', value: 'ראמיפריל, פורוסמיד, ביסופרולול (מינונים לא נמסרו)', source: D, verify: true },
      { id: 'summary', value: 'בן 74 עם יל"ד ואי ספיקת לב (EF 40%), מוצג עם קוצר נשימה מתגבר כשבוע, אורתופניאה ובצקות, לאחר הפסקת פורוסמיד. בבדיקה סימני עומס נוזלים, NT-proBNP גבוה, פגיעה כלייתית קלה.', source: S, verify: true },
      { id: 'differential', value: 'Vascular/Cardiac: החמרת אי ספיקת לב (הסבר מוביל), איסכמיה – טרופונין גבולי, נדרש מעקב סדרתי. Metabolic: סוכרת לא מאובחנת (HbA1c 8.1%). Iatrogenic: הפסקת משתן.', source: S, verify: true },
      { id: 'plan', value: 'משתן IV, מעקב טרופונין סדרתי, ניטור תפוקת שתן ו-Cr, תיקון סוכר/הערכת סוכרת, אקו עדכני.', source: S, verify: true },
    ],
    contradictions: [
      'נאמר "אין סוכרת", אך HbA1c במעבדה הוא 8.1% – מתאים לסוכרת. כדאי לברר ולעדכן את הרקע.',
    ],
    missing_questions: [
      'האם היו כאבי חזה או סינקופה? (PQRST חלקי)',
      'מינוני התרופות הקבועות',
      'מדדים במלר"ד וטיפול שניתן במלר"ד',
      'האם יש חשד לזיהום (חשיפות, טיול בחו"ל)?',
      'סטוריה משפחתית רלוונטית',
    ],
  };
}
module.exports = { demoResult };
