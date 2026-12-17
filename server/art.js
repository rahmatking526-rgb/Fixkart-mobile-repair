// Original placeholder illustrations for the sample products. Replace with real photos in Admin.
const shapes = [
  '<rect x="130" y="70" width="140" height="260" rx="24" fill="#10131c" stroke="#2f7bff" stroke-width="5"/><path d="M155 70v260" stroke="#2f7bff" stroke-width="3"/>',
  '<rect x="130" y="70" width="140" height="260" rx="30" fill="#1b2133" stroke="#6aa5ff" stroke-width="5"/><rect x="148" y="90" width="55" height="55" rx="14" fill="#05070d"/>',
  '<rect x="120" y="80" width="135" height="250" rx="22" fill="#bfe0ff" opacity=".45" stroke="#2f7bff" stroke-width="3"/><rect x="155" y="65" width="135" height="250" rx="22" fill="#dcefff" opacity=".55" stroke="#2f7bff" stroke-width="3"/>',
  '<rect x="130" y="70" width="140" height="260" rx="22" fill="#111" stroke="#888" stroke-width="4"/><path d="M135 280L265 110" stroke="#fff" stroke-width="18" opacity=".18"/>',
  '<rect x="130" y="140" width="140" height="160" rx="28" fill="#f4f6fb" stroke="#2f7bff" stroke-width="5"/><path d="M170 140V95M230 140V95" stroke="#555" stroke-width="16" stroke-linecap="round"/><path d="M215 180l-35 50h30l-12 40 42-55h-30z" fill="#2f7bff"/>',
  '<path d="M110 130c200-70 220 90 40 90s-40 140 140 80" fill="none" stroke="#2f7bff" stroke-width="14"/><rect x="72" y="115" width="52" height="34" rx="8" fill="#222"/><rect x="275" y="283" width="52" height="34" rx="8" fill="#222"/>',
  '<path d="M150 130c0 130 50 90 50 210M250 130c0 130-50 90-50 210" fill="none" stroke="#222" stroke-width="8"/><circle cx="150" cy="115" r="34" fill="#2f7bff"/><circle cx="250" cy="115" r="34" fill="#2f7bff"/>',
  '<rect x="105" y="200" width="190" height="120" rx="55" fill="#10131c" stroke="#2f7bff" stroke-width="5"/><circle cx="160" cy="125" r="33" fill="#10131c"/><path d="M165 130v60" stroke="#10131c" stroke-width="22" stroke-linecap="round"/><circle cx="240" cy="125" r="33" fill="#10131c"/><path d="M235 130v60" stroke="#10131c" stroke-width="22" stroke-linecap="round"/>',
  '<rect x="80" y="130" width="240" height="140" rx="65" fill="#10131c"/><circle cx="145" cy="200" r="44" fill="#1f2a44" stroke="#2f7bff" stroke-width="6"/><circle cx="255" cy="200" r="44" fill="#1f2a44" stroke="#2f7bff" stroke-width="6"/>',
  '<path d="M100 250v-40a100 110 0 01200 0v40" fill="none" stroke="#10131c" stroke-width="22"/><rect x="75" y="220" width="65" height="100" rx="28" fill="#2f7bff"/><rect x="260" y="220" width="65" height="100" rx="28" fill="#2f7bff"/>',
  '<rect x="120" y="75" width="160" height="250" rx="30" fill="#10131c"/><circle cx="170" cy="120" r="7" fill="#2f7bff"/><circle cx="195" cy="120" r="7" fill="#2f7bff"/><circle cx="220" cy="120" r="7" fill="#2f7bff"/><path d="M215 165l-45 65h35l-15 55 55-75h-35z" fill="#6aa5ff"/>',
  '<path d="M200 245v70M140 320h120" stroke="#10131c" stroke-width="20" stroke-linecap="round"/><rect x="100" y="110" width="200" height="140" rx="18" fill="#1b2133" stroke="#2f7bff" stroke-width="6"/><path d="M90 150v60M310 150v60" stroke="#2f7bff" stroke-width="16" stroke-linecap="round"/>',
  '<rect x="150" y="150" width="100" height="175" rx="20" fill="#2f7bff"/><rect x="170" y="105" width="60" height="48" rx="8" fill="#10131c"/><path d="M230 115h35" stroke="#10131c" stroke-width="12"/><circle cx="290" cy="100" r="6" fill="#6aa5ff"/><circle cx="305" cy="125" r="8" fill="#6aa5ff"/>',
];
export function productArt(i, view = 0) {
  const bg = [['#f7f9ff', '#dfe8fb'], ['#eef6ff', '#c9defc'], ['#1a2340', '#080b16']][view];
  const t = ['', 'rotate(-12 200 200)', 'translate(30 30) scale(.85)'][view];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${bg[0]}"/><stop offset="1" stop-color="${bg[1]}"/></linearGradient></defs><rect width="400" height="400" fill="url(#g)"/><ellipse cx="200" cy="348" rx="110" ry="14" fill="#000" opacity=".12"/><g transform="${t}">${view === 2 ? '<circle cx="200" cy="200" r="165" fill="#eef3ff"/>' : ''}${shapes[i]}</g></svg>`;
}
