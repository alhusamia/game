// Class picker and loadout editor.
import { SND } from '../audio/sound.js';
import { PERKS, PERK_SLOTS, STREAKS } from '../config/loadouts.js';
import { ATT_SLOTS, PRIMARIES, WEAPONS, allowedAtt, statBars, stats } from '../config/weapons.js';
import { S, saveS } from '../core/settings.js';
import { $ } from '../core/util.js';
import { CLASSES, classWeapon, saveC, unlocked } from '../game/loadout.js';
import { setHero } from '../render/hero.js';
import { toDeploy, wireSounds } from './screens.js';

// ---------- class picker + loadout editor ----------
const attLabel = c => Object.entries(c.att).map(([sl, id]) => allowedAtt(c.primary, sl).find(a => a.id === id && !['iron', 'std', 'none'].includes(id))?.name).filter(Boolean).join(' · ') || 'No attachments';
export function renderClasses() {
  $('classes').innerHTML = CLASSES.map((c, i) => `<button class="cls" aria-pressed="${i === S.cls}" data-i="${i}"><b>${c.name}</b><span>${unlocked(c.primary) ? WEAPONS[c.primary].full : `${WEAPONS[c.primary].name} 🔒 level ${WEAPONS[c.primary].unlock}`} · ${attLabel(c)}</span></button>`).join('');
  for (const b of $('classes').children) b.onclick = () => { S.cls = +b.dataset.i; saveS(); SND.click(); renderClasses(); const c = CLASSES[S.cls]; setHero(classWeapon(c), c.att); };
  $('pClass').innerHTML = CLASSES.map((c, i) => `<button aria-pressed="${i === S.cls}" data-i="${i}">${c.name}</button>`).join('');
  for (const b of $('pClass').children) b.onclick = () => { S.cls = +b.dataset.i; saveS(); SND.click(); renderClasses(); };
}
let editI = 0;
function renderEditor() {
  const c = CLASSES[editI];
  $('loTabs').innerHTML = CLASSES.map((x, i) => `<button role="tab" aria-pressed="${i === editI}" data-i="${i}">${x.name}</button>`).join('');
  for (const b of $('loTabs').children) b.onclick = () => { editI = +b.dataset.i; SND.click(); renderEditor(); };
  $('loName').value = c.name; $('loName').oninput = () => { c.name = $('loName').value || 'Class'; saveC(); renderClasses(); $('loTabs').children[editI].textContent = c.name; };
  $('loWeapons').innerHTML = PRIMARIES.map(w => `<button class="wcard" aria-pressed="${w === c.primary}" data-w="${w}" ${unlocked(w) ? '' : 'disabled'}><b>${WEAPONS[w].name}</b><span>${unlocked(w) ? WEAPONS[w].type : '🔒 Unlocks at level ' + WEAPONS[w].unlock}</span></button>`).join('');
  for (const b of $('loWeapons').children) b.onclick = () => { c.primary = b.dataset.w; SND.click(); saveC(); renderEditor(); };
  $('loAtt').innerHTML = Object.entries(ATT_SLOTS).map(([sl, label]) => { const opts = allowedAtt(c.primary, sl);
    return `<div class="attrow"><span class="sm">${label}</span>${opts.length ? `<div class="seg">${opts.map(a => `<button aria-pressed="${(c.att[sl] || opts[0].id) === a.id}" data-s="${sl}" data-a="${a.id}">${a.name}</button>`).join('')}</div>`
      : `<span class="sm muted">${WEAPONS[c.primary].scope && sl === 'optic' ? 'Fixed scope' : c.primary === 'sg' ? 'Tube-fed' : 'Not available'}</span>`}</div>`; }).join('');
  for (const b of $('loAtt').querySelectorAll('button')) b.onclick = () => { c.att[b.dataset.s] = b.dataset.a; SND.click(); saveC(); renderEditor(); };
  const now = statBars(stats(c.primary, c.att)), stock = statBars(stats(c.primary));
  $('loStats').innerHTML = Object.entries(now).map(([k, v]) => { const d = Math.round(v - stock[k]);
    return `<div class="stat"><span class="sm">${k}</span><div class="bar"><i style="width:${v}%"></i></div><span class="mono ${d > 0 ? 'up' : d < 0 ? 'down' : 'muted'}" style="font-size:12px">${d ? (d > 0 ? '+' : '') + d : '—'}</span></div>`; }).join('');
  $('loPerks').innerHTML = Object.entries(PERK_SLOTS).map(([sl, label]) => `<div class="perkrow"><span class="sm">${label}</span><div><div class="seg">${PERKS[sl].map(p => `<button aria-pressed="${c.perks[sl] === p.id}" data-ps="${sl}" data-p="${p.id}" title="${p.desc}">${p.name}</button>`).join('')}</div><div class="sm muted" style="margin-top:4px">${PERKS[sl].find(p => p.id === c.perks[sl]).desc}</div></div></div>`).join('');
  for (const b of $('loPerks').querySelectorAll('button')) b.onclick = () => { c.perks[b.dataset.ps] = b.dataset.p; SND.click(); saveC(); renderEditor(); };
  $('loStreaks').innerHTML = Object.entries(STREAKS).map(([id, k]) => `<button class="kschip" aria-pressed="${c.streaks.includes(id)}" data-k="${id}"><b>${k.name} · ${k.kills} kills</b><span>${k.desc}</span></button>`).join('');
  for (const b of $('loStreaks').children) b.onclick = () => { const id = b.dataset.k; if (c.streaks.includes(id)) return; c.streaks.push(id); if (c.streaks.length > 3) c.streaks.shift(); SND.click(); saveC(); renderEditor(); }; // always exactly 3: a new pick replaces the oldest
  setHero(c.primary, c.att); renderClasses(); wireSounds();
}
$('editBtn').onclick = () => { SND.click(); editI = S.cls; $('loadout').classList.remove('hidden'); renderEditor(); $('loWeapons').querySelector('[aria-pressed="true"]')?.focus(); };
$('loDone').onclick = () => { SND.click(); $('loadout').classList.add('hidden'); S.cls = editI; saveS(); toDeploy(); };
addEventListener('keydown', e => { if (e.code === 'Escape' && !$('loadout').classList.contains('hidden')) $('loDone').onclick(); });
