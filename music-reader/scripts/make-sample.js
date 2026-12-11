// יוצר קובץ MusicXML לדוגמה: "אודה לשמחה" ל-4 קולות בסול מז'ור, עם מילים לטנור א׳.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = path.dirname(fileURLToPath(import.meta.url));

const n = (s, o, d) => ({ s, o, d });          // s: "F#" / "Bb" / "C"
const bar1 = (a, b, c, d) => [n(...a, 1), n(...b, 1), n(...c, 1), n(...d, 1)];
// קול = רשימת 8 תיבות; כל תיבה = רשימת תווים [צליל, אוקטבה, משך ברבעים]
const T1 = [
  [['B',4],['B',4],['C',5],['D',5]].map(x=>n(...x,1)), [['D',5],['C',5],['B',4],['A',4]].map(x=>n(...x,1)),
  [['G',4],['G',4],['A',4],['B',4]].map(x=>n(...x,1)), [n('B',4,1.5),n('A',4,.5),n('A',4,2)],
  [['B',4],['B',4],['C',5],['D',5]].map(x=>n(...x,1)), [['D',5],['C',5],['B',4],['A',4]].map(x=>n(...x,1)),
  [['G',4],['G',4],['A',4],['B',4]].map(x=>n(...x,1)), [n('A',4,1.5),n('G',4,.5),n('G',4,2)],
];
const T2 = [
  [['G',4],['G',4],['E',4],['A',4]].map(x=>n(...x,1)), [['A',4],['G',4],['G',4],['F#',4]].map(x=>n(...x,1)),
  [['D',4],['D',4],['F#',4],['G',4]].map(x=>n(...x,1)), [n('G',4,1.5),n('F#',4,.5),n('F#',4,2)],
  [['G',4],['G',4],['E',4],['A',4]].map(x=>n(...x,1)), [['A',4],['G',4],['G',4],['F#',4]].map(x=>n(...x,1)),
  [['D',4],['D',4],['F#',4],['G',4]].map(x=>n(...x,1)), [n('F#',4,1.5),n('D',4,.5),n('D',4,2)],
];
const BAR = [
  [['D',4],['D',4],['G',3],['F#',3]].map(x=>n(...x,1)), [['F#',3],['G',3],['D',4],['D',4]].map(x=>n(...x,1)),
  [['B',3],['B',3],['D',4],['D',4]].map(x=>n(...x,1)), [n('D',4,1.5),n('D',4,.5),n('D',4,2)],
  [['D',4],['D',4],['G',3],['F#',3]].map(x=>n(...x,1)), [['F#',3],['G',3],['D',4],['D',4]].map(x=>n(...x,1)),
  [['B',3],['B',3],['D',4],['D',4]].map(x=>n(...x,1)), [n('D',4,1.5),n('B',3,.5),n('B',3,2)],
];
const BAS = [
  [['G',2],['G',2],['C',3],['D',3]].map(x=>n(...x,1)), [['D',3],['C',3],['G',2],['D',3]].map(x=>n(...x,1)),
  [['G',2],['G',2],['D',3],['G',2]].map(x=>n(...x,1)), [n('G',2,1.5),n('D',3,.5),n('D',3,2)],
  [['G',2],['G',2],['C',3],['D',3]].map(x=>n(...x,1)), [['D',3],['C',3],['G',2],['D',3]].map(x=>n(...x,1)),
  [['G',2],['G',2],['D',3],['G',2]].map(x=>n(...x,1)), [n('D',3,1.5),n('D',3,.5),n('G',2,2)],
];
const parts = [['P1','טנור א׳',T1,'G',true],['P2','טנור ב׳',T2,'G',false],['P3','בריטון',BAR,'F',false],['P4','בס',BAS,'F',false]];
const div = 2;
function noteXml(x, lyric) {
  const m = /^([A-G])(#|b)?$/.exec(x.s);
  const alter = m[2] === '#' ? '<alter>1</alter>' : m[2] === 'b' ? '<alter>-1</alter>' : '';
  const dur = x.d * div;
  const type = x.d >= 4 ? 'whole' : x.d >= 2 ? 'half' : x.d >= 1 ? 'quarter' : 'eighth';
  const dot = [1.5, 3].includes(x.d) ? '<dot/>' : '';
  const t = x.d === 1.5 ? 'quarter' : x.d === .5 ? 'eighth' : type;
  const ly = lyric ? `<lyric number="1"><syllabic>single</syllabic><text>${lyric}</text></lyric>` : '';
  return `<note><pitch><step>${m[1]}</step>${alter}<octave>${x.o}</octave></pitch><duration>${dur}</duration><type>${t}</type>${dot}${ly}</note>`;
}
let xml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1"><work><work-title>אודה לשמחה (דוגמה)</work-title></work>
<part-list>${parts.map(p => `<score-part id="${p[0]}"><part-name>${p[1]}</part-name></score-part>`).join('')}</part-list>
`;
for (const [id, , bars, clef, lyr] of parts) {
  xml += `<part id="${id}">`;
  bars.forEach((bar, i) => {
    xml += `<measure number="${i + 1}">`;
    if (i === 0) xml += `<attributes><divisions>${div}</divisions><key><fifths>1</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>${clef}</sign><line>${clef === 'G' ? 2 : 4}</line></clef></attributes>` + (id === 'P1' ? '<direction><sound tempo="90"/></direction>' : '');
    bar.forEach(x => xml += noteXml(x, lyr ? 'לה' : ''));
    xml += `</measure>`;
  });
  xml += `</part>`;
}
xml += `</score-partwise>\n`;
const out = path.join(dir, '..', 'public', 'samples', 'ode-to-joy.musicxml');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, xml);
console.log('נכתב', out, xml.length, 'בתים');
