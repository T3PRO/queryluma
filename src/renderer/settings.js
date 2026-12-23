// Settings modal: theme, effects, text size, auto-link and progress reset.
import { h, openModal, modalHead, toast } from './dom.js';
import { state, THEMES, applySettings, saveSettings, saveProgress, emit } from './state.js';
import { setSound, sfx } from './sfx.js';
import { emptyProgress } from '../shared/progress.js';

export function openSettings() {
  openModal((box, close) => {
    let armed = false;
    const draw = () => {
      const s = state.settings;
      box.replaceChildren(modalHead('SETTINGS', close),
        h('div', { class: 'set-body' },
          h('h3', {}, 'THEME'),
          h('div', { class: 'swatches' }, THEMES.map(t => h('button', { 'aria-pressed': String(s.theme === t.id), onclick: () => { s.theme = t.id; applySettings(); saveSettings(); draw(); } },
            h('i', { style: { background: `linear-gradient(135deg, ${t.bg} 50%, ${t.accent} 50%)` } }), t.name))),
          h('div', { class: 'set-row' },
            h('label', {}, 'EFFECTS', h('div', { class: 'seg' }, ['full', 'light', 'off'].map(v => h('button', { 'aria-pressed': String(s.fx === v), onclick: () => { s.fx = v; applySettings(); saveSettings(); draw(); } }, v.toUpperCase())))),
            h('label', {}, `TEXT SIZE · ${s.size}px`, h('input', { type: 'range', min: 11, max: 17, value: s.size, style: { '--pct': `${((s.size - 11) / 6) * 100}%` }, oninput: e => { s.size = Number(e.target.value); applySettings(); e.target.style.setProperty('--pct', `${((s.size - 11) / 6) * 100}%`); e.target.parentElement.firstChild.textContent = `TEXT SIZE · ${s.size}px`; }, onchange: () => saveSettings() }))),
          h('h3', {}, 'SOUND'),
          h('label', { class: 'check', style: { display: 'flex', gap: '10px', alignItems: 'center', cursor: 'pointer' } }, h('input', { type: 'checkbox', checked: s.sound, onchange: e => { s.sound = e.target.checked; setSound(s.sound); saveSettings(); emit('settings'); sfx('click'); } }),
            'GAME SOUNDS: blocks, runs, stars, level clear and medals'),
          h('h3', {}, 'BLOCKS'),
          h('label', { class: 'check', style: { display: 'flex', gap: '10px', alignItems: 'center', cursor: 'pointer' } }, h('input', { type: 'checkbox', checked: s.autoLink, onchange: e => { s.autoLink = e.target.checked; saveSettings(); } }),
            'AUTO-LINK: add FROM, JOIN and ON from foreign keys when a column of a new table is dropped'),
          h('label', { class: 'check', style: { display: 'flex', gap: '10px', alignItems: 'center', cursor: 'pointer', marginTop: '10px' } }, h('input', { type: 'checkbox', checked: s.boot, onchange: e => { s.boot = e.target.checked; saveSettings(); } }),
            'BOOT SEQUENCE at start'),
          h('h3', {}, 'PROGRESS'),
          h('p', { class: 'set-note' }, `${Object.keys(state.progress.solved).length} levels cleared · ${state.progress.xp} XP. Progress is saved in the app profile on this computer.`),
          h('button', { class: 'danger', onclick: e => {
            if (!armed) { armed = true; e.target.textContent = 'CLICK AGAIN TO ERASE ALL PROGRESS'; return; }
            state.progress = emptyProgress();
            saveProgress();
            emit('progress');
            toast('PROGRESS RESET', 'Rank, XP, stars, medals and the review schedule start again.', 'amber');
            close();
          } }, 'RESET PROGRESS')),
        h('div', { class: 'm-foot' }, h('span', { class: 'spacer muted' }, 'Keys: Ctrl+Enter run · 1 / 2 blocks or code · H hint · Ctrl+Z undo · K codex · M skill map · Esc back'), h('button', { class: 'primary', onclick: close }, 'DONE')));
    };
    draw();
  });
}
