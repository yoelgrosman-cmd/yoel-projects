/* De-identification layer. Runs in the browser BEFORE anything is sent,
   and again on the server as defense in depth.
   It is a safety net, NOT a guarantee: free-form Hebrew text cannot be
   reliably scrubbed by rules alone. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Scrub = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const L = '\\p{L}';
  const NOT_BEFORE = '(?<![\\p{L}\\p{N}])';
  const NOT_AFTER = '(?![\\p{L}\\p{N}])';
  const WORD = "[\\p{L}'\"\\-]+";

  function pluralize(n, one, many) { return n === 1 ? one : many; }

  /** Convert an absolute date into a relative description so that the
   *  clinical meaning ("echo 8 months ago") survives without the date. */
  function relative(d, ref) {
    const days = Math.round((ref - d) / 86400000);
    if (days < 0) return 'תאריך עתידי';
    if (days === 0) return 'היום';
    if (days === 1) return 'אתמול';
    if (days < 14) return `לפני ${days} ימים`;
    if (days < 60) return `לפני ${Math.round(days / 7)} שבועות`;
    if (days < 730) return `לפני ${Math.round(days / 30)} חודשים`;
    const y = Math.round(days / 365);
    return `לפני ${y} ${pluralize(y, 'שנה', 'שנים')}`;
  }

  function parseDate(dd, mm, yy) {
    let y = +yy;
    if (yy.length === 2) y += y <= 50 ? 2000 : 1900;
    const d = new Date(Date.UTC(y, +mm - 1, +dd));
    if (+mm < 1 || +mm > 12 || +dd < 1 || +dd > 31 || isNaN(d)) return null;
    return d;
  }

  const RULES = [
    ['אימייל', /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, () => '[אימייל]'],
    ['טלפון', new RegExp(`(?<!\\d)(?:\\+?972[-\\s]?|0)(?:[23489]|5\\d|7\\d)[-\\s]?\\d{3}[-\\s]?\\d{4}(?!\\d)`, 'gu'), () => '[טלפון]'],
    ['מספר מזהה', new RegExp(`${NOT_BEFORE}(?:ת\\.?ז\\.?|תעודת זהות|מספר זהות|מס'? ?זהות|מספר תיק|מס'? ?תיק|תיק רפואי|MRN|מספר מקרה|מס'? ?מקרה|מספר ביקור)[:\\s#]*\\d[\\d-]{4,}`, 'giu'), () => '[מספר מזהה]'],
    ['תאריך לידה', new RegExp(`(?:תאריך לידה|ת\\.?ל\\.?|נולד(?:ה)?(?: ב)?|DOB|born)[:\\s]*\\d{1,2}[./-]\\d{1,2}[./-]\\d{2,4}`, 'giu'), () => '[תאריך לידה]'],
    ['תאריך', /(?<![\d./-])(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})(?![\d])/g, (m, dd, mm, yy, ctx) => {
      const d = parseDate(dd, mm, yy);
      return d ? `[${relative(d, ctx.ref)}]` : m;
    }],
    ['כתובת', new RegExp(`${NOT_BEFORE}(?:ברחוב|רחוב|רח'|בשד'|שד'|שדרות|בשדרות)\\s+${WORD}(?:\\s+${WORD})?(?:\\s+\\d{1,4})?`, 'gu'), () => '[כתובת]'],
    ['שם', new RegExp(`${NOT_BEFORE}(?:שם(?: המטופל| המטופלת)?|בשם|מר|גב'|גברת|הגב'|ד"ר|דר'|פרופ'|Mr\\.?|Mrs\\.?|Ms\\.?|Dr\\.?)[:\\s]+${WORD}(?:\\s+${WORD})?`, 'gu'), () => '[שם]'],
    ['מספר מזהה', /(?<![\d.,])\d{9}(?![\d])/g, () => '[מספר מזהה]'],
    ['מספר מזהה', /(?<![\d.,])\d{7,12}(?![\d])/g, () => '[מספר מזהה]'],
  ];

  /**
   * @param {string} text
   * @param {{blocklist?: string[], ref?: Date}} [opts] blocklist = extra words
   *        to hide (e.g. the patient's name, typed by the doctor, kept in memory only)
   * @returns {{text: string, findings: {type: string, original: string}[]}}
   */
  function scrub(text, opts = {}) {
    const ctx = { ref: opts.ref || new Date() };
    const findings = [];
    let out = String(text || '');

    for (const [type, re, fn] of RULES) {
      out = out.replace(re, (...args) => {
        // args: match, ...groups, offset, string  → rebuild group list
        const hasNamed = typeof args[args.length - 1] === 'object';
        const groups = args.slice(1, args.length - (hasNamed ? 3 : 2));
        const rep = fn(args[0], ...groups, ctx);
        if (rep !== args[0]) findings.push({ type, original: args[0] });
        return rep;
      });
    }

    const words = (opts.blocklist || []).map((w) => w.trim()).filter((w) => w.length >= 2);
    for (const w of words) {
      const esc = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      // keep a leading Hebrew prefix letter (ב/ל/ה/מ/ש/ו/כ) so grammar survives
      const re = new RegExp(`(?<![\\p{L}\\p{N}])([בלהמשוכ]{0,2})${esc}(?![\\p{L}\\p{N}])`, 'giu');
      out = out.replace(re, (m, prefix) => {
        findings.push({ type: 'שם (רשימה ידנית)', original: m });
        return `${prefix}[שם]`;
      });
    }
    return { text: out, findings };
  }

  /** Last-resort check used by the server: anything that still looks like an identifier. */
  function looksIdentifying(text) {
    return /(?<![\d.,])\d{9}(?!\d)/.test(text) || /[\w.+-]+@[\w-]+\.[\w.]+/.test(text);
  }

  return { scrub, looksIdentifying, relative };
});
