// Mission list. Positions are [x, height, z]; the player starts at [0, 90, 450] heading to -Z.
const circle = (n, r, y, cx = 0, cz = -200) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [cx + Math.sin(a) * r, y + (i % 3) * 25, cz - Math.cos(a) * r];
  });

export const MISSIONS = [
  {
    id: 'school', icon: '⭕', name: 'בית ספר לטיסה', theme: 'day', type: 'rings',
    text: 'טוסו דרך 10 הטבעות הזהובות. עקבו אחרי החץ הצהוב!',
    label: 'טבעות',
    spots: [[0, 90, 200], [0, 100, -100], [60, 130, -380], [230, 160, -580], [500, 180, -560],
      [690, 190, -330], [680, 150, -30], [500, 120, 200], [230, 90, 290], [0, 80, 100]],
    par: 75, weapons: false,
  },
  {
    id: 'balloons', icon: '🎈', name: 'מסיבת בלונים', theme: 'day', type: 'balloons',
    text: 'הרוח פיזרה 15 בלונים בשמיים. פוצצו את כולם!',
    label: 'בלונים',
    spots: [[0, 95, 100], [40, 100, -120], [-50, 110, -350], ...circle(12, 480, 100)],
    par: 110, weapons: true,
  },
  {
    id: 'snow', icon: '⭐', name: 'כוכבים בשלג', theme: 'snow', type: 'stars',
    text: '12 כוכבי זהב מתחבאים בין ההרים המושלגים. טוסו אליהם ואספו אותם!',
    label: 'כוכבים',
    spots: [[0, 95, 150], [-180, 110, -150], [-450, 150, -320], [-750, 200, -500], [-620, 130, -850],
      [-350, 110, -1000], [-50, 160, -1200], [150, 220, -1350], [450, 150, -1100], [700, 170, -800],
      [520, 110, -450], [200, 90, -200]],
    par: 100, weapons: false,
  },
  {
    id: 'robots', icon: '🤖', name: 'רובוטים שובבים', theme: 'sunset', type: 'robots',
    text: '8 רובוטים שובבים עושים בלגן! פגעו בהם. זהירות מבועות האנרגיה שלהם.',
    label: 'רובוטים',
    spots: [[0, 110, -100], ...circle(7, 520, 130)],
    par: 130, weapons: true,
  },
  {
    id: 'boss', icon: '🎈🤖', name: 'הספינה הענקית', theme: 'night', type: 'boss',
    text: 'רובוט־העל מרחף מעל האיים בספינת אוויר ענקית. ירו בו טילים וכדורים עד שיתעייף וילך הביתה!',
    label: 'ספינה',
    spots: [[0, 170, -450]],
    par: 120, weapons: true,
  },
];

export const FREE_FLIGHT = { id: 'free', name: 'טיסה חופשית', theme: 'day', type: 'free', label: '', spots: [], weapons: true };
