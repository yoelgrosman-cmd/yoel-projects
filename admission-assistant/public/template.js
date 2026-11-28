/* Admission template — mirrors the PDF "קבלה לדוגמא".
   Shared by the browser UI and the Node server (UMD). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TEMPLATE = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  return [
    {
      id: 'patient', title: 'פרטי המטופל והרקע',
      fields: [
        { id: 'sex_age', label: 'מין וגיל', hint: 'בן/בת __ (גיל)' },
        { id: 'family_status', label: 'מצב משפחתי', hint: 'נשוי/גרוש/אלמן/רווק' },
        { id: 'residence', label: 'מתגורר/ת ב', hint: 'בית / מוסד / דיור מוגן' },
        { id: 'functional_status', label: 'סטטוס תפקודי', hint: 'סיעודי? ירידה קוגניטיבית? זכאי לעזרה מביטוח לאומי?' },
        { id: 'background', label: 'ברקע (מחלות רקע)', hint: 'כותרות של מחלות רקע' },
        { id: 'baseline_treatment', label: 'מטופל/ת ב', hint: 'טיפול קבוע בקצרה' },
        { id: 'allergies', label: 'רגישויות', hint: 'תרופות / מזון / אחר' },
        { id: 'surgeries', label: 'ניתוחים בעבר', hint: '' },
      ],
    },
    {
      id: 'prior_adm', title: 'אשפוזים סנטיים',
      fields: [
        { id: 'prior_admissions', label: 'אשפוזים סנטיים', hint: 'תאריך, סיבה, טיפול, תגובה קלינית, המלצות בשחרור' },
      ],
    },
    {
      id: 'hpi', title: 'מחלה נוכחית',
      fields: [
        { id: 'current_illness', label: 'פירוט אנמנזה', hint: 'PQRST: מה מחמיר/מקל, אופי, מיקום, הקרנה, חומרה 1-10, מתי כואב' },
        { id: 'onset', label: 'מתי התחילו התסמינים', hint: '' },
        { id: 'med_compliance', label: 'הקפדה על תרופות קבועות', hint: '' },
        { id: 'infectious_exposure', label: 'חשד למחלה זיהומית', hint: 'חשיפות לחולים, טיול בחו"ל, אוכל בחוץ' },
        { id: 'family_history', label: 'סטוריה משפחתית רלוונטית', hint: '' },
      ],
    },
    {
      id: 'er', title: 'במלר"ד',
      fields: [
        { id: 'er_vitals', label: 'מדדים', hint: '' },
        { id: 'er_exam', label: 'בדיקה גופנית', hint: '' },
        { id: 'er_treatment', label: 'טופל ב', hint: 'כולל טיפול תרופתי/נוזלים' },
      ],
    },
    {
      id: 'tests', title: 'בדיקות עזר',
      fields: [
        { id: 'labs', label: 'מעבדה', hint: '' },
        { id: 'cxr', label: 'צל"ח', hint: '' },
        { id: 'ecg', label: 'אק"ג', hint: '' },
        { id: 'other_imaging', label: 'הדמיות נוספות', hint: 'POCUS, US, CT' },
      ],
    },
    {
      id: 'ward', title: 'בבדיקה במחלקה',
      fields: [
        { id: 'ward_vitals', label: 'מדדים', hint: '' },
        { id: 'ward_exam', label: 'בדיקה גופנית מלאה', hint: 'מראה כללי, טכיפנאה, קולות לב, האזנה לריאות, בטן, גפיים, DVT, אודם' },
        { id: 'ward_source', label: 'חיפוש מקור לחום', hint: 'הלוע, בלוטות לימפה, פריחות' },
      ],
    },
    {
      id: 'history', title: 'תולדות עבר',
      fields: [
        { id: 'history_details', label: 'תולדות עבר – דגשים', hint: 'לב, יל"ד, סכרת, כליות, מושתלי קוצב, אסתמה/COPD, קולונוסקופיה/גסטרוסקופיה' },
      ],
    },
    {
      id: 'meds', title: 'טיפול תרופתי קבוע',
      fields: [
        { id: 'chronic_meds', label: 'רשימת תרופות קבועות', hint: 'כולל מינונים' },
      ],
    },
    {
      id: 'summary', title: 'סיכום קבלה',
      fields: [
        { id: 'summary', label: 'סיכום', hint: 'בן/בת __ עם הרקע המפורט, מציג/ה את הבעיות הפעילות הבאות' },
        { id: 'differential', label: 'אבחנה מבדלת (VITAMIN CDE)', hint: 'Vascular, Infectious, Trauma, Autoimmune, Metabolic, Iatrogenic, Neoplastic, Congenital, Degenerative, Endocrine' },
        { id: 'plan', label: 'תוכנית', hint: '' },
      ],
    },
  ];
});
