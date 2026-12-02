// Settings panel.
import { SND, applyVolume } from '../audio/sound.js';
import { DEF, S, saveS } from '../core/settings.js';
import { $ } from '../core/util.js';

// settings panel (live preview, saved)
const SET_ROWS = [
  ['sens', 'Sensitivity', 'How fast the camera turns with the mouse', .1, 5, .05],
  ['ads', 'ADS sensitivity', 'Multiplier while aiming down sights', .1, 2, .05],
  ['fov', 'Field of view', 'Horizontal field of view in degrees', 70, 110, 1],
  ['volume', 'Master volume', 'Overall game volume', 0, 1, .05],
  ['invert', 'Invert Y', 'Moving the mouse up looks down'],
  ['shake', 'Camera shake', 'Small screen shake when firing and taking damage'],
  ['gfx', 'High quality graphics', 'Ambient occlusion and bloom. Turn off if the game stutters'],
];
export function openSettings() {
  $('settings').classList.remove('hidden');
  $('setRows').innerHTML = SET_ROWS.map(([key, label, desc, min, max, st]) => min === undefined
    ? `<label class="set"><span>${label}<span class="sm">${desc}</span></span><span></span><input type="checkbox" data-k="${key}" ${S[key] ? 'checked' : ''}></label>`
    : `<label class="set"><span>${label}<span class="sm">${desc}</span></span><input type="range" data-k="${key}" min="${min}" max="${max}" step="${st}" value="${S[key]}"><output class="mono">${S[key]}</output></label>`).join('');
  for (const el of $('setRows').querySelectorAll('input')) el.oninput = () => {
    S[el.dataset.k] = el.type === 'checkbox' ? el.checked : +el.value; if (el.nextElementSibling) el.nextElementSibling.textContent = el.value; saveS(); applyVolume();
  };
  $('setRows').querySelector('input').focus();
}
$('setBtn').onclick = () => { SND.click(); openSettings(); };
$('setClose').onclick = () => { SND.click(); $('settings').classList.add('hidden'); };
$('setReset').onclick = () => { Object.assign(S, DEF); saveS(); applyVolume(); openSettings(); };
addEventListener('keydown', e => { if (e.code === 'Escape' && !$('settings').classList.contains('hidden')) $('settings').classList.add('hidden'); });
