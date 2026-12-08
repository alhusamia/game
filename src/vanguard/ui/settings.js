// Settings panel.
import { SND, applyVolume } from '../audio/sound.js';
import { DEF, S, saveS } from '../core/settings.js';
import { $ } from '../core/util.js';
import { renderClasses } from './loadout-editor.js';

// settings panel (live preview, saved)
const SET_ROWS = [
  ['sens', 'Sensitivity', 'How fast the camera turns with the mouse', .1, 5, .05],
  ['ads', 'ADS sensitivity', 'Multiplier while aiming down sights', .1, 2, .05],
  ['fov', 'Field of view', 'Horizontal field of view in degrees', 70, 110, 1],
  ['volume', 'Master volume', 'Overall game volume', 0, 1, .05],
  ['allGuns', 'Free weapons', 'Every gun unlocked, whatever your level: pick any of them for a class in Loadouts'],
  ['invert', 'Invert Y', 'Moving the mouse up looks down'],
  ['motion', 'Camera motion', 'How much the view bobs, leans and dips as you move (%)', 0, 100, 5],
  ['flash', 'Flashes', 'Brightness of muzzle flashes, explosion light and the killcam flash. Lower it if bright flashes bother you (%)', 0, 100, 5],
  ['shake', 'Camera shake', 'Small screen shake when firing and taking damage'],
  ['killcam', 'Headshot killcam', 'Slow-motion bullet camera on a headshot kill (offline only)'],
  ['gfx', 'High quality graphics', 'Ambient occlusion and bloom. Turn off if the game stutters'],
];
let opener = null;
export function openSettings() {
  if ($('settings').classList.contains('hidden')) opener = document.activeElement; $('settings').classList.remove('hidden');
  $('setRows').innerHTML = SET_ROWS.map(([key, label, desc, min, max, st]) => typeof min === 'object'
    ? `<label class="set"><span>${label}<span class="sm">${desc}</span></span><select data-k="${key}">${Object.entries(min).map(([v, t]) => `<option value="${v}" ${S[key] === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`
    : min === undefined
    ? `<label class="set"><span>${label}<span class="sm">${desc}</span></span><span></span><input type="checkbox" data-k="${key}" ${S[key] ? 'checked' : ''}></label>`
    : `<label class="set"><span>${label}<span class="sm">${desc}</span></span><input type="range" data-k="${key}" min="${min}" max="${max}" step="${st}" value="${S[key]}"><output class="mono">${S[key]}</output></label>`).join('');
  for (const el of $('setRows').querySelectorAll('input, select')) el.oninput = () => {
    S[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.tagName === 'SELECT' ? el.value : +el.value; if (el.nextElementSibling) el.nextElementSibling.textContent = el.value; saveS(); applyVolume(); if (el.dataset.k === 'allGuns') renderClasses(); // (the class cards' "unlocks at level" lines)
  };
  $('setRows').querySelector('input').focus();
}
$('setBtn').onclick = () => { SND.click(); openSettings(); };
const closeSettings = () => { $('settings').classList.add('hidden'); opener?.focus?.(); }; // (focus back where it was: keyboard players keep their place)
$('setClose').onclick = () => { SND.back(); closeSettings(); };
$('setReset').onclick = () => { Object.assign(S, DEF); saveS(); applyVolume(); openSettings(); };
addEventListener('keydown', e => { if (e.code === 'Escape' && !$('settings').classList.contains('hidden')) closeSettings(); });
