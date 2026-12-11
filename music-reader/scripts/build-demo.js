// בונה קובץ HTML יחיד (תצוגת הנגן בלבד, עם הדוגמה מובנית) לפרסום כעמוד עצמאי.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pub = f => fs.readFileSync(path.join(root, 'public', f), 'utf8');

function wrap(src) {                         // מודול -> IIFE שמחזיר את מה שיוצא ממנו
  const names = [...src.matchAll(/^export\s+(?:async\s+)?(?:function|const|let|class)\s+([A-Za-z0-9_$]+)/gm)].map(m => m[1]);
  const body = src.replace(/^import .*$/gm, '').replace(/^export\s+/gm, '');
  return `const {${names.join(',')}} = (() => {\n${body}\nreturn {${names.join(',')}};\n})();`;
}
const sample = pub('samples/ode-to-joy.musicxml');
let app = pub('js/app.js').replace(/^import .*$/gm, '');
app = app
  .replace("await (await fetch('/samples/ode-to-joy.musicxml')).text()", 'SAMPLE_XML')
  .replace("if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});", '')
  .replace(/setTop\(\{ title: meta\?\.title \|\| score\.title \|\| 'דוגמה: אודה לשמחה', back: '#\/', menu: !sample \}\)/, "setTop({ title: 'אודה לשמחה (תצוגה)' })")
  .replace(/\(async \(\) => \{\n  cfg = await api[\s\S]*$/, 'viewPlayer({ sample: true });\n');
const api = 'const api = {};';
const js = [wrap(pub('js/musicxml.js')), wrap(pub('js/audio.js')), wrap(pub('js/render.js')), api,
  'const SAMPLE_XML = ' + JSON.stringify(sample) + ';', app].join('\n');
const css = pub('styles.css');
const html = `<!DOCTYPE html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>לומדים תווים – תצוגת נגן</title>
<meta name="claude:search" content="נגן תווים בעברית לתרגול מקהלה. מציג קטע ל-4 קולות על חמשות נפרדות, ואפשר להשמיע אותו בקצב ובמטרונום לבחירה, להשתיק או לבודד כל קול, ולשמוע את שמות התווים. נראה כמו אפליקציית תווים כהה עם דף תווים בהיר.">
<style>${css}
#top{padding-top:10px}</style>
</head>
<body>
<div id="app">
  <header id="top">
    <button id="btnBack" class="icon" hidden>›</button>
    <h1 id="title">🎼 לומדים תווים</h1>
    <button id="btnInstall" class="chip" hidden>התקן</button>
    <button id="btnMenu" class="icon" hidden>⋮</button>
  </header>
  <main id="view"></main>
  <div id="toast" role="status" aria-live="polite"></div>
</div>
<script type="module">
${js}
</script>
</body>
</html>
`;
const out = process.argv[2] || path.join(root, 'demo.html');
fs.writeFileSync(out, html);
console.log('נכתב', out, Math.round(html.length / 1024) + 'KB');
