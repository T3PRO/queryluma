// Line icons (24×24, stroke = currentColor) for worlds, menu tiles, medals and buttons.
const P = {
  grid: '<rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><path d="M3.5 9.5h17M3.5 14.5h17M9.5 9.5v10"/>',
  funnel: '<path d="M3.5 5h17l-6.5 7.5v6l-4 2v-8Z"/>',
  wand: '<path d="M4 20 15 9M13 7l2-2 4 4-2 2Z"/><path d="M6 4v3M4.5 5.5h3M19 14v3M17.5 15.5h3"/>',
  sigma: '<path d="M18 5H6l6.5 7L6 19h12"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.6 0l3-3a4 4 0 0 0-5.6-5.6l-1.2 1.2"/><path d="M14 10a4 4 0 0 0-5.6 0l-3 3a4 4 0 0 0 5.6 5.6l1.2-1.2"/>',
  pen: '<path d="M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19Z"/><path d="M13.5 7l3.5 3.5"/>',
  nest: '<rect x="3.5" y="3.5" width="17" height="17" rx="1.5"/><rect x="7.5" y="7.5" width="9" height="9" rx="1"/><rect x="10.5" y="10.5" width="3" height="3"/>',
  cube: '<path d="M12 3 20 7.5v9L12 21l-8-4.5v-9Z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/>',
  chart: '<path d="M4 20V4M4 20h16"/><path d="M7 16l4-5 3 3 5-7"/>',
  play: '<path d="M7 4.5v15l12-7.5Z"/>',
  map: '<path d="M3.5 6.5 9 4l6 2.5 5.5-2.5v13L15 19.5 9 17l-5.5 2.5Z"/><path d="M9 4v13M15 6.5v13"/>',
  cards: '<rect x="3.5" y="6.5" width="11" height="14" rx="1.5"/><path d="M8 3.5h11a1.5 1.5 0 0 1 1.5 1.5v12"/>',
  nodes: '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="8" r="2.5"/><circle cx="9" cy="18" r="2.5"/><path d="M8.3 7l7.4.6M7 8.3l1.4 7.3M16.6 10l-5.8 6.2"/>',
  radar: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12 18 6"/><circle cx="15.5" cy="9" r="1" fill="currentColor"/>',
  bench: '<rect x="3" y="4.5" width="18" height="15" rx="1.5"/><path d="M7 10l3 2.5L7 15M12.5 15.5H17"/>',
  book: '<path d="M4 5.5A2 2 0 0 1 6 3.5h13.5v15H6a2 2 0 0 0-2 2Z"/><path d="M4 20.5a2 2 0 0 1 2-2h13.5v2H6"/><path d="M8.5 8h7M8.5 11.5h5"/>',
  home: '<path d="M3.5 11 12 4l8.5 7"/><path d="M6 9.5V20h4.5v-5.5h3V20H18V9.5"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="1.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  star: '<path d="M12 3.5l2.6 5.6 6 .7-4.5 4.1 1.2 6-5.3-3-5.3 3 1.2-6L3.4 9.8l6-.7Z"/>',
  wrench: '<path d="M14.5 4.5a4.5 4.5 0 0 0-4.3 5.9L4 16.6 7.4 20l6.2-6.2a4.5 4.5 0 0 0 5.9-4.3l-2.6 2.6-3-.9-.9-3Z"/>',
  bolt: '<path d="M13 3 5 13.5h6L10 21l8-10.5h-6Z"/>',
  rocket: '<path d="M12 3c3.5 2.5 5 6 4.5 10.5L14 16h-4l-2.5-2.5C7 9 8.5 5.5 12 3Z"/><circle cx="12" cy="9.5" r="1.8"/><path d="M10 16l-2 4M14 16l2 4M8.5 13.5 5 15l1 3M15.5 13.5 19 15l-1 3"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>',
  ten: '<path d="M5.5 8 8 6.5V18"/><rect x="11.5" y="6.5" width="7" height="11.5" rx="3.5"/>',
  flame: '<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.2 1-3.6 2.2-4.8.2 1.6.9 2.6 2 3.1C10.6 8.6 11.2 5.6 12 3Z"/>',
  flame2: '<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.2 1-3.6 2.2-4.8.2 1.6.9 2.6 2 3.1C10.6 8.6 11.2 5.6 12 3Z"/><path d="M12 13c.6 1.4 2 2 2 3.5a2 2 0 0 1-4 0c0-1 .8-2 2-3.5Z"/>',
  hundred: '<path d="M3.5 8 5.5 7v10"/><rect x="8" y="7" width="5.5" height="10" rx="2.75"/><rect x="15" y="7" width="5.5" height="10" rx="2.75"/>',
  half: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17A8.5 8.5 0 0 0 12 3.5Z" fill="currentColor" opacity=".35"/>',
  crown: '<path d="M4 17.5 3 7.5l5 4 4-6.5 4 6.5 5-4-1 10Z"/><path d="M4.5 20.5h15"/>',
  gem: '<path d="M6.5 4h11l3.5 5-9 11.5L3 9Z"/><path d="M3 9h18M9.5 4 8 9l4 11.5L16 9l-1.5-5"/>',
  bulb: '<path d="M9 17.5h6M10 20.5h4"/><path d="M12 3.5a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V17h5v-.6c0-.8.4-1.5 1-2A6 6 0 0 0 12 3.5Z"/>',
  reset: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 4v4.5H9"/>',
  sound: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4Z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4Z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
  gear: '<circle cx="12" cy="12" r="3.4"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  db: '<ellipse cx="12" cy="6" rx="7.5" ry="2.8"/><path d="M4.5 6v12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8V6M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8"/>',
  next: '<path d="M5 12h13M13 6l6 6-6 6"/>',
  replay: '<path d="M19.5 12A7.5 7.5 0 1 1 17.3 6.7"/><path d="M19.5 4v4.5H15"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
  medal: '<circle cx="12" cy="14.5" r="5.5"/><path d="M8.5 10 6 3.5h4l2 4 2-4h4L15.5 10"/><path d="M12 12v5"/>',
};

export function icon(name, cls = '') {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('class', `ico ${cls}`);
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = P[name] || P.star;
  return s;
}

export const iconHtml = (name, cls = '') => `<svg viewBox="0 0 24 24" class="ico ${cls}" aria-hidden="true">${P[name] || P.star}</svg>`;

// The guide bot: a hex drone with one eye. Its mood (idle, happy, sad, think) is set with a class on the wrapper.
export const BOT_SVG = `<svg viewBox="0 0 64 64" class="bot-svg" aria-hidden="true">
  <path class="bot-ant" d="M32 9V3"/><circle class="bot-tip" cx="32" cy="3" r="2.2"/>
  <path class="bot-shell" d="M32 9 52 20.5v23L32 55 12 43.5v-23Z"/>
  <path class="bot-face" d="M20 26h24v13a3 3 0 0 1-3 3H23a3 3 0 0 1-3-3Z"/>
  <g class="bot-eyes"><ellipse class="bot-eye" cx="26.5" cy="33" rx="3" ry="3.6"/><ellipse class="bot-eye" cx="37.5" cy="33" rx="3" ry="3.6"/></g>
  <path class="bot-mouth" d="M27 38.5q5 3 10 0"/>
  <path class="bot-fin l" d="M12 30 6 34l6 4"/><path class="bot-fin r" d="M52 30l6 4-6 4"/>
</svg>`;
