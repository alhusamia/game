// Parametric gun models built from extruded side profiles (used for viewmodel, bots and menu).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WEAPONS } from '../config/weapons.js';
import { V3 } from '../core/util.js';
import { GUNDARK, GUNMETAL, LENS, POLY, RECV, RED, TAN, TUBE } from './materials.js';

// side-profile extrusion: pts are [z, y] pairs in metres (z negative = toward the muzzle), extruded w wide around x = 0 with bevelled edges
function sideProf(pts, w, holes = [], bevel = .0022) {
  const sh = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  for (const h of holes) sh.holes.push(new THREE.Path(h.map(([z, y]) => new THREE.Vector2(z, y))));
  const d = Math.max(.001, w - bevel * 2), g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 6 });
  g.translate(0, 0, -d / 2); g.rotateY(-Math.PI / 2); return g;
}
const qb = ([ax, ay], [cx, cy], [bx, by], n = 6) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [u * u * ax + 2 * u * t * cx + t * t * bx, u * u * ay + 2 * u * t * cy + t * t * by]; });
const slotPts = (z0, z1, y0, y1) => [[z0, y0], [z1, y0], [z1, y1], [z0, y1]]; // through-slot outline
export function makeWeapon(wid = 'ar', att = {}) {
  const g = new THREE.Group(), ROT = Math.PI / 2;
  const B = (w, h, d) => new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * .22), C = (r1, r2, l, n = 18) => new THREE.CylinderGeometry(r1, r2, l, n);
  const part = (geo, mat, x, y, z, rx = 0, name) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; if (name) g.userData[name] = m; g.add(m); return m; };
  const many = (mat, geos, parent = g) => { const m = new THREE.Mesh(mergeGeometries(geos.map(x => x.index ? x.toNonIndexed() : x)), mat); parent.add(m); return m; };
  const magGroup = (x, y, z) => { const m = new THREE.Group(); m.position.set(x, y, z); g.add(m); g.userData.mag = m; g.userData.magY = y; return m; };
  const hipRot = [.03, .09, -.24]; // canted so the side of the gun faces you, muzzle toward the crosshair
  function addOptic(y0, cz) {
    if (att.optic === 'holo') { // boxy holographic sight: base + controls, open hood, faint window, reticle dot
      part(B(.034, .014, .078), RECV, 0, y0 + .007, cz); part(B(.028, .01, .022), RECV, 0, y0 + .019, cz + .03);
      const w = .044, h = .034, cy = y0 + .016 + h / 2;
      for (const sx of [-1, 1]) part(B(.004, h + .004, .05), RECV, sx * w / 2, cy, cz - .012);
      part(B(w + .004, .004, .05), RECV, 0, cy + h / 2, cz - .012);
      part(new THREE.PlaneGeometry(w - .004, h - .002), LENS, 0, cy, cz - .034);
      part(new THREE.SphereGeometry(.0017, 8, 6), RED, 0, cy, cz - .038); g.userData.sightY = cy;
    } else { // tube red dot on a riser
      part(B(.022, .018, .032), RECV, 0, y0 + .009, cz); const cy = y0 + .018 + .0175;
      part(new THREE.CylinderGeometry(.0175, .0175, .062, 24, 1, true), TUBE, 0, cy, cz - .004, ROT);
      for (const zz of [-.035, .027]) { const r = part(new THREE.TorusGeometry(.0175, .0022, 8, 24), RECV, 0, cy, cz + zz); }
      part(C(.004, .004, .012), RECV, .019, cy, cz - .004, 0).rotation.z = ROT; part(C(.004, .004, .01), RECV, 0, cy + .02, cz - .004); // turrets
      part(new THREE.CircleGeometry(.0165, 24), LENS, 0, cy, cz - .034);
      part(new THREE.SphereGeometry(.0013, 8, 6), RED, 0, cy, cz - .03); g.userData.sightY = cy;
    }
  }
  if (wid === 'pistol') {
    const slide = part(sideProf([[.07, .01], [.07, .038], [.064, .043], [-.112, .043], [-.12, .036], [-.12, .01]], .027), RECV, 0, 0, 0, 0, 'ch'); // slide (recoils)
    many(GUNDARK, Array.from({ length: 6 }, (_, i) => new THREE.BoxGeometry(.0285, .022, .0018).translate(0, .027, .058 - i * .0055)), slide);           // rear serrations
    many(GUNDARK, [new THREE.BoxGeometry(.003, .012, .036).translate(.0125, .034, -.012)], slide);                                                     // ejection port
    many(RECV, [new THREE.BoxGeometry(.004, .007, .008).translate(-.0065, .047, .062), new THREE.BoxGeometry(.004, .007, .008).translate(.0065, .047, .062), new THREE.BoxGeometry(.003, .008, .004).translate(0, .047, -.108)], slide); // sights
    part(sideProf([[.066, .01], [-.108, .01], [-.108, -.002], [-.03, -.004], [-.026, -.03], [.004, -.032], [.024, -.012], [.066, -.012]], .025, [[[-.02, -.007], [-.018, -.025], [.0, -.026], [.012, -.01]]]), POLY, 0, 0, 0);
    part(sideProf([[.012, -.008], [.064, -.008], [.088, -.108], [.082, -.117], [.046, -.117], [.03, -.06], [.016, -.03]], .03), POLY, 0, 0, 0);
    part(C(.0055, .0055, .012), GUNDARK, 0, .026, -.121, ROT); part(B(.004, .016, .005), RECV, 0, -.018, -.004, -.3); // muzzle, trigger
    const mag = magGroup(0, -.07, .05), mm = new THREE.Mesh(B(.022, .08, .032), RECV); mm.rotation.x = -.25; mag.add(mm);
    Object.assign(g.userData, { muzzle: new V3(0, .026, -.128), sightY: .051, len: .3, chZ: 0, hipRot: [.02, .12, -.2],
      pose: { hip: [.12, -.13, -.33], ads: [0, -.051, -.34], sprint: [.12, -.3, -.38] }, glove: [[0, -.075, .055], [-.012, -.075, .055]] });
    return g;
  }
  if (wid === 'sg') {
    part(sideProf([[.13, -.03], [.13, .036], [-.13, .036], [-.13, -.03]], .05), RECV, 0, 0, 0);
    part(B(.002, .022, .07), GUNDARK, .026, .012, .02); part(B(.006, .016, .02), RECV, 0, .042, .09, 0, 'ch');                                      // ejection port, rear sight
    part(sideProf([[.13, .03], [.42, .012], [.44, .022], [.452, -.1], [.425, -.106], [.25, -.06], [.175, -.07], [.155, -.13], [.122, -.134], [.102, -.075], [.112, -.036], [.13, -.03]], .042), TAN, 0, 0, 0); // pistol-grip stock
    part(sideProf([[.448, .024], [.462, .024], [.462, -.104], [.448, -.104]], .046), POLY, 0, 0, 0);                                                    // recoil pad
    part(sideProf([[.04, -.03], [.0, -.058], [.07, -.06], [.11, -.034]], .009, [[[.046, -.034], [.016, -.051], [.064, -.052], [.09, -.036]]]), RECV, 0, 0, 0); // trigger guard
    part(C(.013, .013, .56), RECV, 0, .02, -.41, ROT); part(C(.0075, .0075, .004), GUNDARK, 0, .02, -.69, ROT); part(C(.011, .011, .42), RECV, 0, -.012, -.34, ROT);
    const pump = magGroup(0, -.012, -.3); pump.add(new THREE.Mesh(sideProf([[.075, .012], [-.075, .012], [-.08, -.006], [-.075, -.024], [.075, -.024], [.08, -.006]], .054), TAN));
    many(GUNDARK, Array.from({ length: 7 }, (_, i) => new THREE.BoxGeometry(.057, .003, .005).translate(0, -.016, -.045 + i * .015)), pump); g.userData.pumpZ = -.3;
    part(new THREE.SphereGeometry(.004, 10, 8), RECV, 0, .038, -.66);
    if (att.optic === 'reddot' || att.optic === 'holo') addOptic(.036, .02);
    Object.assign(g.userData, { muzzle: new V3(0, .02, -.69), sightY: g.userData.sightY || .042, len: .78, chZ: .09, hipRot,
      pose: { hip: [.17, -.17, -.46], ads: [0, -(g.userData.sightY || .042), -.46], sprint: [.14, -.29, -.5] }, glove: [[.01, -.1, .15], [-.01, -.045, -.3]] });
    return g;
  }
  // ---------- rifle family: AR / battle rifle / SMGs / LMG / DMR / bolt sniper share one anatomy with different proportions ----------
  const P = {
    ar: { rec: .25, hg: .3, bar: .19, br: .0105, mag: 'curved', stock: 'ctr', fur: TAN },
    br: { rec: .28, hg: .3, bar: .22, br: .012, mag: 'box20', stock: 'ctr', fur: POLY, brake: true },
    smg: { rec: .2, hg: .13, bar: .05, br: .0095, mag: 'straight', stock: 'fold', fur: POLY },
    smg2: { rec: .22, hg: .1, bar: .06, br: .01, mag: 'straight', stock: 'fold', fur: TAN, slant: true },
    lmg: { rec: .32, hg: .34, bar: .28, br: .014, mag: 'box', stock: 'heavy', fur: POLY, bipod: true, handle: true },
    dmr: { rec: .28, hg: .34, bar: .3, br: .012, mag: 'short', stock: 'ctr', fur: TAN },
    sr: { rec: .3, hg: .3, bar: .46, br: .012, mag: 'short', stock: 'precision', fur: POLY, bolt: true, bipod: true, brake: true },
  }[wid];
  const B2 = P.rec / 2, F = -B2, mz0 = -P.rec * .26, mw = P.mag === 'straight' ? .028 : .043, gz = B2 * .45, front = F - P.hg;
  // upper receiver + port, deflector, forward assist
  part(sideProf([[B2, -.004], [B2, .036], [F, .036], [F, -.004]], .03), RECV, 0, 0, 0);
  part(B(.002, .016, .056), GUNDARK, .0155, .018, .005); part(B(.006, .014, .014), RECV, .017, .02, .045); if (!P.bolt) part(C(.0065, .0065, .022), RECV, .015, .022, .07, ROT);
  // lower receiver: magwell, trigger guard, trigger, bolt catch
  part(sideProf([[B2 - .004, -.004], [B2 - .004, -.026], [B2 - .03, -.03], [gz, -.036], [mz0 + mw, -.036], [mz0 + mw, -.07], [mz0 - mw, -.07], [mz0 - mw - .004, -.05], [F + .012, -.022], [F + .012, -.004]], .027), RECV, 0, 0, 0);
  if (P.slant) part(sideProf([[mz0 + mw, -.036], [F + .01, -.03], [F + .03, -.105], [mz0 + mw - .006, -.105]], .03), P.fur, 0, 0, 0);
  part(sideProf([[mz0 + mw, -.034], [mz0 + mw + .004, -.06], [gz - .01, -.062], [gz - .006, -.036]], .008, [[[mz0 + mw + .006, -.038], [mz0 + mw + .009, -.056], [gz - .014, -.057], [gz - .012, -.038]]]), RECV, 0, 0, 0);
  part(B(.005, .022, .006), RECV, 0, -.046, (mz0 + mw + gz) / 2 + .004, -.25); part(B(.004, .014, .02), RECV, -.0145, -.012, mz0 + mw + .01);
  // pistol grip (the precision stock has its own)
  if (P.stock !== 'precision') part(sideProf([[gz - .018, -.034], [gz + .02, -.034], [gz + .05, -.123], [gz + .046, -.132], [gz + .016, -.132], [gz + .006, -.112], [gz, -.095], [gz - .006, -.082], [gz - .004, -.066], [gz - .016, -.045]], .028), POLY, 0, 0, 0);
  // stock
  const s0 = B2 + .055;
  if (P.stock === 'ctr' || P.stock === 'heavy') { part(C(.0145, .0145, .21), RECV, 0, .006, B2 + .1, ROT); part(C(.018, .018, .012), RECV, 0, .006, B2 + .008, ROT); }
  if (P.stock === 'ctr') { part(sideProf([[s0, .027], [s0 + .19, .031], [s0 + .2, .035], [s0 + .206, -.085], [s0 + .19, -.089], [s0 + .1, -.046], [s0, -.024]], .038), P.fur, 0, 0, 0); part(sideProf([[s0 + .2, .036], [s0 + .216, .036], [s0 + .216, -.091], [s0 + .2, -.091]], .042), POLY, 0, 0, 0); }
  else if (P.stock === 'heavy') part(sideProf([[s0 - .05, .03], [s0 + .2, .03], [s0 + .212, -.092], [s0 + .1, -.07], [s0 - .05, -.034]], .045), POLY, 0, 0, 0);
  else if (P.stock === 'fold') part(sideProf([[B2, .022], [B2 + .2, .024], [B2 + .204, -.062], [B2 + .186, -.066], [B2, -.022]], .02, [[[B2 + .02, .009], [B2 + .172, .011], [B2 + .172, -.048], [B2 + .02, -.011]]]), POLY, 0, 0, 0);
  else part(sideProf([[B2, .028], [B2 + .06, .03], [B2 + .1, .05], [B2 + .24, .05], [B2 + .27, .04], [B2 + .282, -.1], [B2 + .24, -.106], [B2 + .2, -.07], [B2 + .13, -.07], [B2 + .095, -.125], [B2 + .055, -.13], [B2 + .035, -.06], [B2, -.03]], .04,
    [[[B2 + .075, -.02], [B2 + .17, -.025], [B2 + .15, -.056], [B2 + .095, -.056]]]), P.fur, 0, 0, 0); // precision thumbhole stock with cheek riser
  // handguard with M-LOK through-slots (you can see the barrel through them)
  const holes = []; for (let z = F - .03; z - .03 > front + .012; z -= .045) holes.push(slotPts(z, z - .03, -.013, -.004));
  part(sideProf([[F, .036], [front, .036], [front, -.012], [front + .012, -.026], [F - .004, -.026], [F, -.02]], .046, holes), P.fur, 0, 0, 0);
  // top rail with teeth across receiver + handguard
  part(B(.022, .008, P.rec + P.hg - .01), RECV, 0, .04, -P.hg / 2);
  { const t = []; for (let z = B2 - .008; z > front + .008; z -= .01) t.push(new THREE.BoxGeometry(.026, .004, .005).translate(0, .046, z)); many(RECV, t); }
  // barrel (starts inside the handguard), muzzle device / suppressor
  const bl = P.bar + (att.barrel === 'long' ? .08 : att.barrel === 'short' ? -.04 : 0);
  part(C(P.br, P.br, bl + P.hg, 18), GUNMETAL, 0, .012, F - (P.hg + bl) / 2, ROT); let mz = front - bl;
  if (att.barrel === 'supp') { part(C(.02, .02, .16, 24), POLY, 0, .012, mz - .08, ROT); part(C(.006, .006, .003), GUNDARK, 0, .012, mz - .161, ROT); mz -= .16; }
  else if (P.brake) { part(C(.016, .016, .06, 20), GUNMETAL, 0, .012, mz - .03, ROT); many(GUNDARK, [0, 1, 2].flatMap(i => [-1, 1].map(sx => new THREE.BoxGeometry(.004, .012, .007).translate(sx * .0145, .012, mz - .012 - i * .016)))); mz -= .06; }
  else { part(C(.011, .011, .05, 18), GUNMETAL, 0, .012, mz - .025, ROT); many(GUNDARK, [0, 1, 2, 3].map(k => { const a = k / 4 * Math.PI * 2 + .4; return new THREE.BoxGeometry(.003, .003, .03).translate(Math.cos(a) * .0105, .012 + Math.sin(a) * .0105, mz - .035); })); part(C(.006, .006, .002), GUNDARK, 0, .012, mz - .0505, ROT); mz -= .05; }
  // magazine (moves during reloads)
  const ext = att.mag === 'ext' ? 1.45 : att.mag === 'fast' ? .9 : 1, mag = magGroup(0, -.05, mz0), mgeo = (pts, w, mat = POLY, x = 0) => { const m = new THREE.Mesh(sideProf(pts, w), mat); m.position.x = x; mag.add(m); };
  if (P.mag === 'curved') { const L = .19 * ext; mgeo([[.031, 0], [-.031, 0], ...qb([-.031, 0], [-.034, -L * .58], [-.058, -L]).slice(1), [-.05, -L - .01], ...qb([.004, -L - .008], [.03, -L * .52], [.031, 0]).slice(0, -1)], .023); mgeo([[-.06, -L - .002], [.006, -L], [.007, -L - .012], [-.058, -L - .014]], .027, RECV); }
  else if (P.mag === 'straight') { const L = .17 * ext; mgeo([[.02, 0], [-.02, 0], [-.024, -L], [.016, -L]], .02); mgeo([[-.026, -L], [.018, -L], [.018, -L - .01], [-.026, -L - .01]], .024, RECV); }
  else if (P.mag === 'box20') { const L = .12 * ext; mgeo([[.033, 0], [-.033, 0], ...qb([-.033, 0], [-.035, -L * .6], [-.046, -L]).slice(1), [.022, -L]], .027); }
  else if (P.mag === 'short') { const L = .075 * ext; mgeo([[.033, 0], [-.033, 0], [-.035, -L], [.031, -L]], .026); }
  else { mgeo([[.06, .01], [-.06, .01], [-.06, -.1 * ext], [.06, -.1 * ext]], .09, POLY, -.025); mgeo([[.05, .02], [-.05, .02], [-.05, .008], [.05, .008]], .03, RECV, .02); } // LMG box + feed
  // charging handle / bolt
  if (P.bolt) { const bolt = new THREE.Group(); bolt.position.set(0, .02, B2 - .04); g.add(bolt); g.userData.ch = bolt;
    bolt.add(new THREE.Mesh(C(.009, .009, .09), GUNMETAL).rotateX(ROT)); const arm = new THREE.Mesh(C(.0035, .0035, .045), GUNMETAL); arm.position.set(.022, -.01, .025); arm.rotation.z = 1.1; bolt.add(arm);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(.0085, 12, 10), POLY); knob.position.set(.042, -.02, .025); bolt.add(knob); }
  else { const ch = new THREE.Group(); ch.position.set(0, .03, B2 + .004); ch.add(new THREE.Mesh(B(.012, .008, .03), RECV), new THREE.Mesh(B(.05, .008, .012), RECV).translateZ(.012)); g.add(ch); g.userData.ch = ch; }
  // LMG carry handle + bipods
  if (P.handle) part(B(.016, .022, .12), POLY, 0, .065, mz0 - .02);
  if (P.bipod) { for (const sx of [-1, 1]) part(C(.0042, .0042, .17), GUNMETAL, sx * .012, -.036, front + .1, ROT); part(B(.03, .012, .02), RECV, 0, -.03, front + .016); }
  if (att.under === 'vgrip') part(sideProf([[.016, 0], [-.016, 0], [-.02, -.08], [.012, -.082]], .028), POLY, 0, -.026, front + P.hg * .45);
  if (att.under === 'agrip') part(sideProf([[.05, 0], [-.03, 0], [-.04, -.03], [.03, -.012]], .03), POLY, 0, -.026, front + P.hg * .5);
  // sights: fixed scope (DMR / sniper), optic, or folding iron sights
  if (WEAPONS[wid].scope) {
    const sy = .098, so = wid === 'sr' ? .03 : .025;
    part(C(.0155, .0155, .2, 24), RECV, 0, sy, -.01, ROT); part(C(.0155, so, .065, 24), RECV, 0, sy, -.14, ROT); part(C(.019, .0155, .05, 24), RECV, 0, sy, .115, ROT);
    part(new THREE.CircleGeometry(so - .002, 24), LENS, 0, sy, -.1735).rotation.y = Math.PI;
    part(C(.0085, .0085, .024), RECV, 0, sy + .02, -.02); part(C(.0085, .0085, .024), RECV, .02, sy, -.02).rotation.z = ROT;
    for (const zz of [-.06, .045]) { part(C(.019, .019, .014, 24), RECV, 0, sy, zz, ROT); part(B(.014, sy - .05, .014), RECV, 0, (sy + .05) / 2, zz); }
    g.userData.sightY = sy;
  } else if (att.optic === 'reddot' || att.optic === 'holo') addOptic(.05, .01);
  else {
    const iy = .074; // rear aperture + front post on the sight line
    part(B(.022, .012, .02), RECV, 0, .054, B2 - .025); for (const sx of [-1, 1]) part(B(.004, .022, .012), RECV, sx * .009, .066, B2 - .025);
    part(new THREE.TorusGeometry(.0038, .0016, 8, 16), RECV, 0, iy, B2 - .025);
    part(B(.022, .012, .016), RECV, 0, .054, front + .02); for (const sx of [-1, 1]) part(B(.003, .026, .01), RECV, sx * .009, .068, front + .02);
    part(B(.0028, .022, .004), RECV, 0, iy - .009, front + .02); g.userData.sightY = iy + .002;
  }
  const sy = g.userData.sightY;
  Object.assign(g.userData, { muzzle: new V3(0, .012, mz), len: -mz + .1, chZ: g.userData.ch.position.z, hipRot,
    pose: { hip: [.17, -.165, -.44], ads: [0, -sy, WEAPONS[wid].scope ? -.4 : -.47], sprint: [.14, -.25, -.44] },
    glove: [[.01, -.1, P.stock === 'precision' ? B2 + .085 : gz + .035], [-.01, -.045, front + P.hg * .45]] });
  return g;
}
