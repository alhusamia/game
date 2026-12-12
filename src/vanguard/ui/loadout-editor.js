// Class picker and loadout editor.
import { SND } from '../audio/sound.js';
import { DEF_CLASSES, LETHALS, PERKS, PERK_SLOTS, STREAKS, classCode, readClassCode } from '../config/loadouts.js';
import { ATT_SLOTS, GUN_LV, PRIMARIES, WEAPONS, allowedAtt, gunLv, statBars, stats, validAtt } from '../config/weapons.js';
import { S, prof, saveS } from '../core/settings.js';
import { $, pick } from '../core/util.js';
import { CLASSES, classWeapon, resetWeapon, saveC, unlocked } from '../game/loadout.js';
import { MODE_ID } from '../config/modes.js';
import { match } from '../core/state.js';
import { player } from '../game/characters.js';
import { setHero } from '../render/hero.js';
import { pickShowcase } from '../render/showcase.js';
import { showPanel, toDeploy, wireSounds } from './screens.js';
import { GUNS, SKINS, gunsReady, hasSkins } from '../render/gun-models.js';
import { requestThumbs, showGun, thumbs, thumbsReady } from '../render/gunsmith.js';

// ---------- class picker + loadout editor ----------
const skinOf = c => (hasSkins(c.primary) && SKINS[c.skin]?.c ? c.skin : ''); // the class's skin, if its gun takes one
const attLabel = c => [SKINS[skinOf(c)]?.name, ...Object.entries(c.att).map(([sl, id]) => allowedAtt(c.primary, sl).find(a => a.id === id && !['iron', 'std', 'none'].includes(id))?.name)].filter(Boolean).join(' · ') || 'No attachments';
const clsCard = (c, i) => `<button class="cls" aria-pressed="${i === S.cls}" data-i="${i}"><b>${c.name}</b>
    <span>${unlocked(c.primary) ? WEAPONS[c.primary].full : `${WEAPONS[c.primary].name} · unlocks at level ${WEAPONS[c.primary].unlock}`}</span><span class="att">${attLabel(c)}</span></button>`;
export function renderClasses() {
  $('classes').innerHTML = CLASSES.map(clsCard).join('');
  for (const b of $('classes').children) b.onclick = () => { if (+b.dataset.i === S.cls) return; S.cls = +b.dataset.i; saveS(); SND.click(); renderClasses(); $('classes').children[S.cls].focus(); };
  const c = CLASSES[S.cls] || CLASSES[0], w = classWeapon(c); setHero(w, c.skin); // the print: this class's real gun, its true length in the caption
  $('capClass').textContent = c.name; $('capGun').textContent = `${WEAPONS[w].full}${GUNS[w] ? ` · ${GUNS[w].len.toFixed(2)} m` : ''}`;
  $('pClass').innerHTML = CLASSES.map((c, i) => `<button aria-pressed="${i === S.cls}" data-i="${i}">${c.name}</button>`).join('');
  for (const b of $('pClass').children) b.onclick = () => { S.cls = +b.dataset.i; saveS(); SND.click(); renderClasses(); if (MODE_ID === 'sd' && match.state === 'countdown' && player.alive) resetWeapon(); }; // S&D countdown: now, as 1 / 2 / 3 do (otherwise: next spawn)
}
// the weapon pick (deploy screen): the same cards, every gun as a chip, the gun's stats; the gun on its stand (render/showcase.js)
export function renderPick() {
  $('pickCards').innerHTML = CLASSES.map(clsCard).join('');
  for (const b of $('pickCards').children) b.onclick = () => pickClass(+b.dataset.i);
  const c = CLASSES[S.cls] || CLASSES[0], w = classWeapon(c);
  $('pickGuns').innerHTML = PRIMARIES.map(g => `<button class="gchip" aria-pressed="${g === w}" data-w="${g}" ${unlocked(g) ? '' : 'disabled'} title="${WEAPONS[g].full}${unlocked(g) ? '' : ` · unlocks at level ${WEAPONS[g].unlock}`}">${thumbs[g] ? `<img src="${thumbs[g]}" alt="">` : ''}<span>${WEAPONS[g].name.split(' ')[0]}</span></button>`).join(''); // every gun, one click: it becomes this class's
  if (PRIMARIES.filter(unlocked).length > 1) $('pickGuns').insertAdjacentHTML('beforeend', '<button class="gchip" data-rand="1" title="A random gun you have unlocked"><i class="gq">?</i><span>Random</span></button>');
  for (const b of $('pickGuns').children) b.onclick = () => b.dataset.rand ? pickGun(pick(PRIMARIES.filter(g => unlocked(g) && g !== w))) : pickGun(b.dataset.w);
  showGun(w, w === c.primary ? c.att : {}, skinOf(c)); // on the stand (render/showcase.js): a new gun spins in
  $('pickStats').innerHTML = Object.entries(statBars(stats(w, w === c.primary ? c.att : {}))).map(([k, v]) => `<div class="stat"><span>${k}</span><span class="bar"><i style="width:${v}%"></i></span><b>${Math.round(v)}</b></div>`).join('');
}
export function pickGun(id) { const c = CLASSES[S.cls] || CLASSES[0]; if (!unlocked(id) || c.primary === id) return; c.primary = id; saveC(); SND.click(); renderClasses(); renderPick(); pickShowcase(); $('pickGuns').querySelector(`[data-w="${id}"]`)?.focus(); }
export const cycleGun = d => { const open = PRIMARIES.filter(unlocked), c = CLASSES[S.cls] || CLASSES[0], i = open.indexOf(classWeapon(c)); pickGun(open[(i + d + open.length) % open.length]); }; // Q / E on the pick
export function pickClass(i) { if (i === S.cls || !CLASSES[i]) return; S.cls = i; saveS(); SND.click(); renderClasses(); renderPick(); pickShowcase(); $('pickCards').children[i].focus(); }
let editI = 0;
// stat bars: the base bar up to the lower value, a green (+) or red (−) segment for the change. Normally the change is the class's attachments
// against the stock gun; while an option is hovered it is that option against the current build.
function renderStats(c, hover) {
  const now = statBars(stats(c.primary, c.att)), from = hover ? now : statBars(stats(c.primary)), to = hover ? statBars(stats(c.primary, hover)) : now;
  $('loStats').innerHTML = Object.keys(now).map(k => { const a = from[k], b = to[k], d = Math.round(b - a), lo = Math.min(a, b);
    return `<div class="stat"><span>${k}</span><span class="bar"><i class="base" style="width:${lo}%"></i><i class="${b > a ? 'gain' : 'loss'}" style="left:${lo}%;width:${Math.abs(b - a)}%"></i></span><b>${Math.round(b)}</b><em class="${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${d ? (d > 0 ? '+' : '−') + Math.abs(d) : ''}</em></div>`; }).join('');
}
function renderEditor() {
  const c = CLASSES[editI];
  $('loReset').textContent = 'Reset class'; delete $('loReset').dataset.armed;
  $('loTabs').innerHTML = CLASSES.map((x, i) => `<button role="tab" aria-pressed="${i === editI}" data-i="${i}">${x.name}</button>`).join('');
  for (const b of $('loTabs').children) b.onclick = () => { editI = +b.dataset.i; SND.click(); renderEditor(); };
  $('loName').value = c.name; $('loName').oninput = () => { c.name = $('loName').value.replace(/[<>&"']/g, '') || 'Class'; saveC(); renderClasses(); $('loTabs').children[editI].textContent = c.name; }; // (names kept plain text: they are shown as HTML)
  $('loWeapons').innerHTML = PRIMARIES.map(w => `<button class="wcard" aria-pressed="${w === c.primary}" data-w="${w}" ${unlocked(w) ? '' : 'disabled'}><span class="pic">${thumbs[w] ? `<img src="${thumbs[w]}" alt="">` : ''}</span><b>${WEAPONS[w].name}</b><span>${unlocked(w) ? WEAPONS[w].type + ` · TTK ${((Math.ceil(100 / (WEAPONS[w].body * (WEAPONS[w].pellets || 1))) - 1) * 60 / WEAPONS[w].rpm).toFixed(2)} s to ${WEAPONS[w].falloffStart} m` + (prof.gunK?.[w] ? ` · Lv ${gunLv(prof.gunK[w])} · ${prof.gunK[w]} kills` : '') : 'Unlocks at level ' + WEAPONS[w].unlock}</span></button>`).join(''); // (your kills with each gun, from Records)
  for (const b of $('loWeapons').children) { b.onclick = () => { c.primary = b.dataset.w; SND.click(); saveC(); renderEditor(); $('loWeapons').querySelector(`[data-w="${c.primary}"]`)?.focus(); };
    b.onmouseenter = b.onfocus = () => showGun(b.dataset.w, b.dataset.w === c.primary ? c.att : {}, c.skin); b.onmouseleave = b.onblur = () => showGun(c.primary, c.att, c.skin); } // hover a gun: see it on the stand
  $('loAtt').innerHTML = Object.entries(ATT_SLOTS).map(([sl, label]) => { const opts = allowedAtt(c.primary, sl);
    return `<div class="attrow"><span class="sm">${label}</span>${opts.length ? `<div class="seg">${opts.map(a => `<button aria-pressed="${(c.att[sl] || opts[0].id) === a.id}" data-s="${sl}" data-a="${a.id}">${a.name}</button>`).join('')}</div>`
      : `<span class="sm muted">${sl === 'optic' ? 'Fixed optic' : c.primary === 'sg' ? 'Tube-fed' : 'Not available'}</span>`}</div>`; }).join('');
  for (const b of $('loAtt').querySelectorAll('button')) { b.onclick = () => { c.att[b.dataset.s] = b.dataset.a; SND.click(); saveC(); renderEditor(); };
    b.onmouseenter = b.onfocus = () => { const a = { ...c.att, [b.dataset.s]: b.dataset.a }; renderStats(c, a); showGun(c.primary, a, c.skin); }; b.onmouseleave = b.onblur = () => { renderStats(c); showGun(c.primary, c.att, c.skin); }; } // hover / focus an option: fitted on the gun, its change on the bars // hover / focus an option: its change on the bars
  if (hasSkins(c.primary)) { // skin: a finish for the gun's furniture (hover to see it on the stand)
    $('loAtt').insertAdjacentHTML('beforeend', `<div class="attrow"><span class="sm">Skin</span><div class="seg skins">${Object.entries(SKINS).map(([k, s]) => { const sw = s.c || [s.sw];
      const lock = s.lv && !S.allGuns && gunLv(prof.gunK?.[c.primary] || 0) < s.lv; // mastery skins: earned with that gun
      return `<button aria-pressed="${(c.skin || 'fde') === k}" data-skin="${k}" ${lock ? `disabled title="Reach weapon level ${s.lv} with this gun (${GUN_LV[s.lv - 2]} kills)"` : ''}><i class="sw" style="background:${sw.length > 1 ? `conic-gradient(${sw.map(x => '#' + x.toString(16).padStart(6, '0')).join(',')})` : '#' + sw[0].toString(16).padStart(6, '0')}"></i>${s.name}${lock ? ` · lv ${s.lv}` : ''}</button>`; }).join('')}</div></div>`);
    for (const b of $('loAtt').querySelectorAll('[data-skin]')) { b.onclick = () => { c.skin = b.dataset.skin; SND.click(); saveC(); renderEditor(); $('loAtt').querySelector(`[data-skin="${c.skin}"]`)?.focus(); };
      b.onmouseenter = b.onfocus = () => showGun(c.primary, c.att, b.dataset.skin); b.onmouseleave = b.onblur = () => showGun(c.primary, c.att, c.skin); } }
  renderStats(c); showGun(c.primary, c.att, c.skin);
  $('loPerks').innerHTML = Object.entries(PERK_SLOTS).map(([sl, label]) => `<div class="perkrow"><span class="sm">${label}</span><div><div class="seg">${PERKS[sl].map(p => `<button aria-pressed="${c.perks[sl] === p.id}" data-ps="${sl}" data-p="${p.id}" title="${p.desc}">${p.name}</button>`).join('')}</div><div class="sm muted" style="margin-top:4px">${PERKS[sl].find(p => p.id === c.perks[sl]).desc}</div></div></div>`).join('') + `<div class="perkrow"><span class="sm">Lethal · key 4</span><div><div class="seg">${LETHALS.map(l => `<button aria-pressed="${(c.lethal || 'frag') === l.id}" data-l="${l.id}" title="${l.desc}">${l.name}</button>`).join('')}</div><div class="sm muted" style="margin-top:4px">${LETHALS.find(l => l.id === (c.lethal || 'frag')).desc}</div></div></div>`;
  for (const b of $('loPerks').querySelectorAll('button')) b.onclick = () => { if (b.dataset.l) c.lethal = b.dataset.l; else c.perks[b.dataset.ps] = b.dataset.p; SND.click(); saveC(); renderEditor(); };
  $('loStreaks').innerHTML = Object.entries(STREAKS).map(([id, k]) => `<button class="kschip" aria-pressed="${c.streaks.includes(id)}" data-k="${id}"><b>${k.name} · ${k.kills} kills</b><span>${k.desc}</span></button>`).join('');
  for (const b of $('loStreaks').children) b.onclick = () => { const id = b.dataset.k; if (c.streaks.includes(id)) return; c.streaks.push(id); if (c.streaks.length > 3) c.streaks.shift(); SND.click(); saveC(); renderEditor(); }; // always exactly 3: a new pick replaces the oldest
  renderClasses(); setHero(c.primary, c.skin); $('capClass').textContent = c.name; $('capGun').textContent = `${WEAPONS[c.primary].full} · ${attLabel(c)}`; wireSounds(); // (the caption under the gunsmith: the class being edited)
}
$('editBtn').onclick = () => { SND.click(); showPanel(null); editI = S.cls; $('loadout').classList.remove('hidden'); renderEditor(); $('loWeapons').querySelector('[aria-pressed="true"]')?.focus(); };
const codeMsg = t => { $('loCodeMsg').textContent = t; };
$('loCopy').onclick = async () => { const t = classCode(CLASSES[editI]); try { await navigator.clipboard.writeText(t); codeMsg('Code copied. Send it to a friend.'); } catch { $('loCode').value = t; $('loCode').select(); codeMsg('Copy the code from the box.'); } };
$('loLoad').onclick = () => { const r = readClassCode($('loCode').value, PRIMARIES, validAtt); SND.click();
  if (!r) return codeMsg('That code isn\'t a Vanguard class.');
  if (!unlocked(r.primary)) return codeMsg(`${WEAPONS[r.primary].full} unlocks at level ${stats(r.primary).unlock}.`);
  const c = CLASSES[editI]; Object.assign(c, r); if (!SKINS[c.skin] || (SKINS[c.skin].lv && !S.allGuns && gunLv(prof.gunK?.[c.primary] || 0) < SKINS[c.skin].lv)) delete c.skin; saveC(); $('loCode').value = ''; renderEditor(); codeMsg(`Loaded into ${c.name}.`); };
$('loRand').onclick = () => { const c = CLASSES[editI], w = pick(PRIMARIES.filter(unlocked)); // a random class from what you have unlocked (the name and skin stay; the gun's own skin falls back if it isn't earned)
  c.primary = w; c.att = {}; for (const sl of Object.keys(ATT_SLOTS)) { const o = allowedAtt(w, sl); if (o.length) c.att[sl] = pick(o).id; }
  for (const sl of Object.keys(PERK_SLOTS)) c.perks[sl] = pick(PERKS[sl]).id; c.lethal = pick(LETHALS).id;
  const ks = Object.keys(STREAKS); c.streaks = []; while (c.streaks.length < 3) { const k = pick(ks); if (!c.streaks.includes(k)) c.streaks.push(k); }
  if (c.skin && SKINS[c.skin]?.lv && !S.allGuns && gunLv(prof.gunK?.[w] || 0) < SKINS[c.skin].lv) delete c.skin; saveC(); SND.click(); renderEditor(); };
$('loReset').onclick = () => { const b = $('loReset'); if (!b.dataset.armed) { b.dataset.armed = 1; b.textContent = 'Click again to reset'; SND.click(); return; } CLASSES[editI] = structuredClone(DEF_CLASSES[editI % 3]); saveC(); SND.click(); renderEditor(); renderClasses(); }; // back to the starting gun, attachments, perks and streaks (two clicks)
$('loDone').onclick = () => { SND.back(); $('loadout').classList.add('hidden'); S.cls = editI; saveS(); toDeploy(); $('editBtn').focus(); };
addEventListener('keydown', e => { if (e.code === 'Escape' && !$('loadout').classList.contains('hidden')) $('loDone').onclick(); });
gunsReady.then(renderClasses); // (a skin shows on the class cards once its gun's model is in)
requestThumbs([...PRIMARIES, 'pistol']); thumbsReady.then(() => { if (!$('loadout').classList.contains('hidden')) renderEditor(); if (!$('loading').classList.contains('hidden')) renderPick(); }); // the weapon cards' pictures (render/gunsmith.js)
