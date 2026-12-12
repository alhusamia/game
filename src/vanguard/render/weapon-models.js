// Parametric gun models built from extruded side profiles (used for viewmodel, bots and menu).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { WEAPONS } from '../config/weapons.js';
import { V3 } from '../core/util.js';
import { GUNDARK, GUNMETAL, POLY, RECV, RED, TAN, STIPPLE } from './materials.js';
import { assetsReady, envTex } from './scene.js';

// ---------- finishes ----------
// edge wear: on bevels between a part's flat side and its outline (|normal.x| between ~.1 and ~.95) the finish is chipped to the
// material underneath, in a noisy pattern; flat faces get a faint smudge variation. Works in geometry space, so no UVs needed.
const NOISE = `float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
const f3 = v => v.toFixed(3);
function worn(base, { col, metal, rough, amt }) {
  const m = base.clone();
  m.onBeforeCompile = sh => {
    sh.uniforms.wCol = { value: new THREE.Color(col) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOp; varying vec3 vOn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOp = position; vOn = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vOp; varying vec3 vOn; uniform vec3 wCol;\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float wax = abs(normalize(vOn).x), wbev = smoothstep(.42, .58, wax) * (1. - smoothstep(.78, .92, wax)); // crest of the edge only
        float wr = wbev * smoothstep(.5, .7, vn(vOp * 320.) * .65 + vn(vOp * 60.) * .35) * ${f3(amt)}, wsm = vn(vOp * 22.);
        diffuseColor.rgb = mix(diffuseColor.rgb * (.88 + .24 * wsm), wCol, wr);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor * (.8 + .4 * wsm), ${f3(rough)}, wr);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, ${f3(metal)}, wr);`);
  };
  m.customProgramCacheKey = () => `worn${col}${amt}`;
  return m;
}
// neutral finishes: own env map at reduced strength so black parts read charcoal, not sky-blue navy
const tune = (m, o) => Object.assign(m.clone(), o), env = [];
const BARREL = new THREE.MeshStandardMaterial({ color: 0x1c1c1d, metalness: .8, roughness: .34, bumpMap: GUNMETAL.bumpMap, bumpScale: .4, roughnessMap: GUNMETAL.roughnessMap });
const TUNED = new Map([[RECV, tune(RECV, { color: new THREE.Color(0x3a3936), metalness: .25, roughness: .46 })], [POLY, tune(POLY, { color: new THREE.Color(0x262626) })], [TAN, TAN.clone()], [GUNMETAL, BARREL]]);
const WORN = new Map([[RECV, { col: 0x77797c, metal: .85, rough: .38, amt: .9 }], [POLY, { col: 0x4a4a4c, metal: 0, rough: .4, amt: .5 }], [TAN, { col: 0xc4ae8a, metal: 0, rough: .45, amt: .6 }]].map(([k, w]) => [k, worn(TUNED.get(k), w)]));
const CARRIER = new THREE.MeshStandardMaterial({ color: 0x5f5f60, metalness: .95, roughness: .28 }); // bolt carrier / barrel hood: bare steel
const BRASS = new THREE.MeshStandardMaterial({ color: 0xb8893c, metalness: 1, roughness: .28 }), COPPER = new THREE.MeshStandardMaterial({ color: 0xa8623a, metalness: 1, roughness: .3 });
let LASER; const HULL = new THREE.MeshStandardMaterial({ color: 0x8e1d18, roughness: .55 }), RUBBER = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: .92, bumpMap: STIPPLE, bumpScale: .8 });
// coated optics: thin-film iridescence gives the green/amber glint of real lens coatings
const glass = opacity => new THREE.MeshPhysicalMaterial({ color: 0x1c2a36, metalness: 0, roughness: .04, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide,
  iridescence: 1, iridescenceIOR: 1.9, iridescenceThicknessRange: [280, 620], clearcoat: 1, envMapIntensity: 2.2 });
const LENS = glass(.22), OBJ = glass(.78);
const TUBE = WORN.get(RECV).clone(); TUBE.side = THREE.DoubleSide;
for (const [m, k] of [...TUNED.values(), ...WORN.values(), TUBE].map(m => [m, m.metalness > .5 ? .6 : .35]).concat([[CARRIER, .8], [BRASS, .9], [COPPER, .9], [HULL, .4], [RUBBER, .3]])) env.push([m, k]);
assetsReady.then(() => { for (const [m, k] of env) { m.envMap = envTex; m.envMapIntensity = k; m.needsUpdate = true; } });
// roll marks: engraved text on the left side (canvas texture on a decal plane)
const CAL = { ar: '5.56×45', br: '7.62×51', smg: '9×19', smg2: '.45 ACP', lmg: '5.56×45', dmr: '7.62×51', sr: '.338 LM', sg: '12 GA', pistol: '.45 ACP' };
const markCache = new Map();
function rollMark(wid, w, h) {
  if (!markCache.has(wid)) {
    const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w); const x = c.getContext('2d'), fs = c.height * .36;
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `600 ${fs}px "Helvetica Neue", Arial, sans-serif`;
    x.fillText('VANGUARD ARMS', 256, c.height * .3, 500); x.font = `${fs * .8}px "Helvetica Neue", Arial, sans-serif`; x.fillText(`${WEAPONS[wid].name.toUpperCase()}  ·  CAL ${CAL[wid]}`, 256, c.height * .72, 500);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    markCache.set(wid, new THREE.MeshStandardMaterial({ map: t, color: 0x8f9398, metalness: .6, roughness: .4, transparent: true, opacity: .75, alphaTest: .2, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateY(-Math.PI / 2), markCache.get(wid)); m.userData.fine = true; return m; // fine = skipped on far-away bot rifles
}

// side-profile extrusion: pts are [z, y] pairs in metres (z negative = toward the muzzle), extruded w wide around x = 0 with bevelled edges
function sideProf(pts, w, holes = [], bevel = .0026) { // bevel >= 4 mm: rounded edge that keeps the outline (faces inset), smooth-shaded
  const sh = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y))), round = bevel >= .004;
  for (const h of holes) sh.holes.push(new THREE.Path(h.map(([z, y]) => new THREE.Vector2(z, y))));
  const d = Math.max(.001, w - bevel * 2); let g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: round ? -bevel : 0, bevelSegments: round ? 5 : 3, curveSegments: 8 });
  if (round) g = toCreasedNormals(g, .6);
  g.translate(0, 0, -d / 2); g.rotateY(-Math.PI / 2); g.userData.flat = true; return g;
}
const finish = (geo, mat) => (geo.userData.flat || geo instanceof RoundedBoxGeometry) && WORN.get(mat) || TUNED.get(mat) || mat; // flat-sided parts get edge wear
const qb = ([ax, ay], [cx, cy], [bx, by], n = 6) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [u * u * ax + 2 * u * t * cx + t * t * bx, u * u * ay + 2 * u * t * cy + t * t * by]; });
export function makeWeapon(wid = 'ar', att = {}) {
  const g = new THREE.Group(), ROT = Math.PI / 2;
  const B = (w, h, d) => new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * .22), C = (r1, r2, l, n = 18) => new THREE.CylinderGeometry(r1, r2, l, n);
  const mesh = (geo, mat) => new THREE.Mesh(geo, finish(geo, mat));
  const part = (geo, mat, x, y, z, rx = 0, name) => { const m = mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; if (name) g.userData[name] = m; g.add(m); return m; };
  const tagged = (kind, fn, slot = '') => { const n0 = g.children.length; fn(); for (let i = n0; i < g.children.length; i++) Object.assign(g.children[i].userData, { att: kind, slot }); }; // slot: where a real model fits it (render/gun-models.js fitAtts)
  g.userData.attIds = { ...att }; // attachments / fitted scope: kept when a real model replaces the gun
  const many = (mat, geos, parent = g) => { const m = new THREE.Mesh(mergeGeometries(geos.map(x => x.index ? x.toNonIndexed() : x)), TUNED.get(mat) || mat); parent.add(m); return m; };
  const pin = (x, y, z, r, l, mat = GUNMETAL) => part(C(r, r, l, 14), mat, x, y, z).rotation.z = ROT; // cylinder across the gun (pins, screws, buttons)
  const mark = (x, y, z, w, h) => { const m = rollMark(wid, w, h); m.position.set(x, y, z); g.add(m); };
  const magGroup = (x, y, z) => { const m = new THREE.Group(); m.position.set(x, y, z); g.add(m); g.userData.mag = m; g.userData.magY = y; return m; };
  const hipRot = [.03, .15, -.06]; // a touch of cant, muzzle toward the crosshair (modern FPS hip carry: near upright)
  function addOptic(y0, cz) {
    if (att.optic === 'holo') { // boxy holographic sight: base + controls, open hood, faint window, reticle dot
      part(B(.034, .014, .078), RECV, 0, y0 + .007, cz); part(B(.028, .01, .022), RECV, 0, y0 + .019, cz + .03);
      for (const k of [0, 1, 2]) pin(.0145, y0 + .019, cz + .022 + k * .008, .0022, .003, RUBBER); // control buttons
      const w = .044, h = .034, cy = y0 + .016 + h / 2;
      for (const sx of [-1, 1]) part(B(.004, h + .004, .05), RECV, sx * w / 2, cy, cz - .012);
      part(B(w + .004, .004, .05), RECV, 0, cy + h / 2, cz - .012);
      part(new THREE.PlaneGeometry(w - .004, h - .002), LENS, 0, cy, cz - .034);
      part(new THREE.SphereGeometry(.0017, 8, 6), RED, 0, cy, cz - .038); g.userData.sightY = cy;
    } else { // tube red dot on a riser
      part(B(.022, .018, .032), RECV, 0, y0 + .009, cz); const cy = y0 + .018 + .0175;
      part(new THREE.CylinderGeometry(.0175, .0175, .062, 32, 1, true), TUBE, 0, cy, cz - .004, ROT);
      for (const zz of [-.035, .027]) part(new THREE.TorusGeometry(.0175, .0022, 8, 32), RECV, 0, cy, cz + zz);
      part(C(.0045, .0045, .012), RECV, .019, cy, cz - .004, 0).rotation.z = ROT; part(C(.0045, .0045, .01), RECV, 0, cy + .02, cz - .004); // turrets
      part(new THREE.CircleGeometry(.0165, 32), LENS, 0, cy, cz - .034);
      part(new THREE.SphereGeometry(.0013, 8, 6), RED, 0, cy, cz - .03); g.userData.sightY = cy;
    }
  }
  if (wid === 'pistol') {
    const slide = part(sideProf([[.07, .01], [.07, .038], [.064, .043], [-.112, .043], [-.12, .036], [-.12, .01]], .027, [], .006), RECV, 0, 0, 0, 0, 'ch'); // slide (recoils)
    many(GUNDARK, Array.from({ length: 6 }, (_, i) => new THREE.BoxGeometry(.0285, .022, .0018).translate(0, .027, .058 - i * .0055)), slide);           // rear serrations
    many(GUNDARK, Array.from({ length: 4 }, (_, i) => new THREE.BoxGeometry(.0285, .018, .0016).translate(0, .029, -.078 - i * .005)), slide);          // front serrations
    many(GUNDARK, [new THREE.BoxGeometry(.003, .012, .036).translate(.0125, .034, -.012)], slide);                                                     // ejection port
    many(CARRIER, [new THREE.BoxGeometry(.012, .0035, .03).translate(.0045, .0415, -.012), new THREE.BoxGeometry(.0012, .008, .03).translate(.0128, .034, -.012)], slide); // barrel hood in the port
    many(RECV, [new THREE.BoxGeometry(.004, .007, .008).translate(-.0065, .047, .062), new THREE.BoxGeometry(.004, .007, .008).translate(.0065, .047, .062), new THREE.BoxGeometry(.003, .008, .004).translate(0, .047, -.108)], slide); // sights
    many(new THREE.MeshBasicMaterial({ color: 0xd8f0a0 }), [new THREE.BoxGeometry(.0012, .002, .0012).translate(0, .049, -.1055)], slide); // front sight dot
    const sm = rollMark(wid, .07, .012); sm.position.set(-.0137, .026, -.035); slide.add(sm);
    part(sideProf([[.066, .01], [-.108, .01], [-.108, -.002], [-.03, -.004], [-.026, -.03], [.004, -.032], [.024, -.012], [.066, -.012]], .025, [[[-.02, -.007], [-.018, -.025], [.0, -.026], [.012, -.01]]], .004), POLY, 0, 0, 0);
    part(sideProf([[.012, -.008], [.064, -.008], [.088, -.108], [.082, -.117], [.046, -.117], [.03, -.06], [.016, -.03]], .03, [], .009), POLY, 0, 0, 0);
    part(B(.002, .006, .03), RECV, -.0135, .006, -.03); pin(-.0128, -.012, .014, .0035, .003, RECV); pin(-.0128, .004, .03, .0025, .004);    // slide stop, mag release, pin
    part(C(.0055, .0055, .012), GUNDARK, 0, .026, -.121, ROT); part(C(.0035, .0035, .004), CARRIER, 0, .014, -.11, ROT); part(B(.004, .016, .005), RECV, 0, -.018, -.004, -.3); // muzzle, guide rod, trigger
    const mag = magGroup(0, -.07, .05), mm = mesh(B(.022, .08, .032), RECV); mm.rotation.x = -.25; mag.add(mm);
    const bp = mesh(B(.026, .008, .036), POLY); bp.position.set(0, -.04, .01); bp.rotation.x = -.25; mag.add(bp);
    Object.assign(g.userData, { muzzle: new V3(0, .026, -.128), sightY: .051, len: .3, chZ: 0, hipRot: [.02, .1, -.04],
      pose: { hip: [.11, -.095, -.42], ads: [0, -.051, -.34], sprint: [.09, -.03, -.4] }, glove: [[0, -.075, .055], [-.012, -.075, .055]] });
    return g;
  }
  if (wid === 'sg') {
    part(sideProf([[.13, -.03], [.13, .036], [-.13, .036], [-.13, -.03]], .05, [], .012), RECV, 0, 0, 0);
    part(B(.002, .022, .07), GUNDARK, .026, .012, .02); part(B(.0012, .014, .06), CARRIER, .0268, .012, .02); part(B(.006, .016, .02), RECV, 0, .042, .09, 0, 'ch'); // ejection port + bolt, rear sight
    part(B(.03, .002, .08), GUNDARK, 0, -.031, -.02);                                                                                                // loading port
    part(sideProf([[.13, .03], [.42, .012], [.44, .022], [.452, -.1], [.425, -.106], [.25, -.06], [.175, -.07], [.155, -.13], [.122, -.134], [.102, -.075], [.112, -.036], [.13, -.03]], .042, [], .013), TAN, 0, 0, 0); // pistol-grip stock
    part(sideProf([[.448, .024], [.462, .024], [.462, -.104], [.448, -.104]], .046, [], .005), RUBBER, 0, 0, 0);                                    // recoil pad
    part(sideProf([[.04, -.03], [.0, -.058], [.07, -.06], [.11, -.034]], .009, [[[.046, -.034], [.016, -.051], [.064, -.052], [.09, -.036]]]), RECV, 0, 0, 0); // trigger guard
    part(C(.013, .013, .56), BARREL, 0, .02, -.41, ROT); part(C(.0075, .0075, .004), GUNDARK, 0, .02, -.69, ROT); part(C(.011, .011, .42), RECV, 0, -.012, -.34, ROT);
    part(C(.0125, .0125, .02), BARREL, 0, -.012, -.56, ROT);                                                                                         // mag tube cap
    part(B(.008, .004, .5), RECV, 0, .035, -.42); many(RECV, Array.from({ length: 9 }, (_, i) => new THREE.BoxGeometry(.004, .004, .004).translate(0, .031, -.2 - i * .055))); // vent rib + posts
    pin(.026, .0, .07, .003, .003); pin(.026, .0, -.09, .003, .003); mark(-.0252, .006, -.02, .11, .02);
    // side saddle with four shells on the left
    part(B(.003, .032, .085), RECV, -.0265, .002, .035);
    for (let i = 0; i < 4; i++) { const z = .005 + i * .02; part(C(.0095, .0095, .042, 16), HULL, -.0365, -.006, z); part(C(.0098, .0098, .012, 16), BRASS, -.0365, .021, z); }
    const pump = magGroup(0, -.012, -.3); pump.add(mesh(sideProf([[.075, .012], [-.075, .012], [-.08, -.006], [-.075, -.024], [.075, -.024], [.08, -.006]], .054, [], .014), TAN));
    many(GUNDARK, Array.from({ length: 7 }, (_, i) => new THREE.BoxGeometry(.057, .003, .005).translate(0, -.016, -.045 + i * .015)), pump); g.userData.pumpZ = -.3;
    part(new THREE.SphereGeometry(.004, 10, 8), BRASS, 0, .041, -.66);
    if (att.optic === 'reddot' || att.optic === 'holo') tagged('att', () => addOptic(.036, .02), 'optic');
    if (att.barrel === 'supp') tagged('att', () => { part(C(.024, .024, .17, 32), POLY, 0, .02, -.775, ROT); for (const zz of [-.694, -.856]) part(C(.0245, .0245, .008, 32), BARREL, 0, .02, zz, ROT); }, 'muzzle');
    Object.assign(g.userData, { muzzle: new V3(0, .02, -.69), sightY: g.userData.sightY || .042, len: .78, chZ: .09, hipRot,
      pose: { hip: [.16, -.09, -.38], ads: [0, -(g.userData.sightY || .042), -.46], sprint: [.14, -.29, -.5] }, glove: [[.01, -.1, .15], [-.01, -.045, -.3]] });
    return g;
  }
  // ---------- rifle family: AR / battle rifle / SMGs / LMG / DMR / bolt sniper share one anatomy with different proportions ----------
  const P = {
    ar: { rec: .25, hg: .3, bar: .19, br: .0105, mag: 'curved', stock: 'ctr', fur: TAN },
    br: { rec: .28, hg: .3, bar: .22, br: .012, mag: 'box20', stock: 'ctr', fur: POLY, brake: true },
    smg: { rec: .2, hg: .13, bar: .05, br: .0095, mag: 'straight', stock: 'fold', fur: POLY },
    smg2: { rec: .22, hg: .1, bar: .06, br: .01, mag: 'straight', stock: 'fold', fur: TAN, slant: true },
    lmg: { rec: .32, hg: .34, bar: .28, br: .014, mag: 'box', stock: 'heavy', fur: POLY, bipod: true, handle: true },
    dmr: { rec: .28, hg: .34, bar: .3, br: .012, mag: 'short', stock: 'ctr', fur: TAN, flutes: true },
    sr: { rec: .3, hg: .3, bar: .46, br: .012, mag: 'short', stock: 'precision', fur: POLY, bolt: true, bipod: true, brake: true, flutes: true },
  }[wid];
  const B2 = P.rec / 2, F = -B2, mz0 = -P.rec * .26, mw = P.mag === 'straight' ? .028 : .043, gz = B2 * .45, front = F - P.hg;
  // upper receiver + port (bolt carrier visible inside), deflector, forward assist
  part(sideProf([[B2, -.004], [B2, .036], [F, .036], [F, -.004]], .03, [], .005), RECV, 0, 0, 0);
  part(B(.002, .016, .056), GUNDARK, .0155, .018, .005); part(B(.0012, .009, .046), CARRIER, .0163, .018, .005);
  part(B(.006, .014, .014), RECV, .017, .02, .045); if (!P.bolt) part(C(.0065, .0065, .022), RECV, .015, .022, .07, ROT);
  // lower receiver: magwell, trigger guard, trigger, bolt catch, takedown pins, selector, mag release, roll mark
  part(sideProf([[B2 - .004, -.004], [B2 - .004, -.026], [B2 - .03, -.03], [gz, -.036], [mz0 + mw, -.036], [mz0 + mw, -.07], [mz0 - mw, -.07], [mz0 - mw - .004, -.05], [F + .012, -.022], [F + .012, -.004]], .027, [], .004), RECV, 0, 0, 0);
  if (P.slant) part(sideProf([[mz0 + mw, -.036], [F + .01, -.03], [F + .03, -.105], [mz0 + mw - .006, -.105]], .03, [], .007), P.fur, 0, 0, 0);
  part(sideProf([[mz0 + mw, -.034], [mz0 + mw + .004, -.06], [gz - .01, -.062], [gz - .006, -.036]], .008, [[[mz0 + mw + .006, -.038], [mz0 + mw + .009, -.056], [gz - .014, -.057], [gz - .012, -.038]]]), RECV, 0, 0, 0);
  part(B(.005, .022, .006), RECV, 0, -.046, (mz0 + mw + gz) / 2 + .004, -.25); part(B(.004, .014, .02), RECV, -.0145, -.012, mz0 + mw + .01);
  pin(0, -.012, F + .02, .0034, .03); pin(0, -.012, B2 - .022, .0034, .03); pin(.0142, -.026, mz0 + mw + .009, .0045, .003, RECV);
  pin(-.0142, -.017, gz - .004, .0055, .002, RECV); part(B(.0025, .0045, .02), RECV, -.0152, -.017, gz - .012, .35);        // selector hub + lever
  mark(-.0138, -.053, mz0, mw * 1.7, Math.min(.02, mw * .42));
  // pistol grip (the precision stock has its own)
  if (P.stock !== 'precision') part(sideProf([[gz - .018, -.034], [gz + .02, -.034], [gz + .05, -.123], [gz + .046, -.132], [gz + .016, -.132], [gz + .006, -.112], [gz, -.095], [gz - .006, -.082], [gz - .004, -.066], [gz - .016, -.045]], .028, [], .008), POLY, 0, 0, 0);
  // stock
  const s0 = B2 + .055;
  if (P.stock === 'ctr' || P.stock === 'heavy') { part(C(.0145, .0145, .21), RECV, 0, .006, B2 + .1, ROT); part(C(.018, .018, .012), RECV, 0, .006, B2 + .008, ROT);
    many(GUNDARK, [0, 1, 2, 3].map(k => new THREE.BoxGeometry(.004, .004, .013).translate(Math.cos(k * ROT + .78) * .0175, .006 + Math.sin(k * ROT + .78) * .0175, B2 + .008))); } // castle-nut notches
  if (P.stock === 'ctr') { part(sideProf([[s0, .027], [s0 + .19, .031], [s0 + .2, .035], [s0 + .206, -.085], [s0 + .19, -.089], [s0 + .1, -.046], [s0, -.024]], .038, [], .011), P.fur, 0, 0, 0);
    part(sideProf([[s0 + .2, .036], [s0 + .216, .036], [s0 + .216, -.091], [s0 + .2, -.091]], .042, [], .005), RUBBER, 0, 0, 0); part(B(.01, .006, .03), RECV, 0, -.03, s0 + .06); // butt pad, adjust lever
    part(new THREE.TorusGeometry(.0055, .0016, 8, 16), GUNMETAL, -.0195, .012, s0 + .17).rotation.y = ROT; }                                                     // QD sling cup
  else if (P.stock === 'heavy') { part(sideProf([[s0 - .05, .03], [s0 + .2, .03], [s0 + .212, -.092], [s0 + .1, -.07], [s0 - .05, -.034]], .045, [], .012), POLY, 0, 0, 0);
    part(sideProf([[s0 + .2, .031], [s0 + .216, .031], [s0 + .228, -.094], [s0 + .212, -.094]], .047, [], .005), RUBBER, 0, 0, 0); }
  else if (P.stock === 'fold') part(sideProf([[B2, .022], [B2 + .2, .024], [B2 + .204, -.062], [B2 + .186, -.066], [B2, -.022]], .02, [[[B2 + .02, .009], [B2 + .172, .011], [B2 + .172, -.048], [B2 + .02, -.011]]], .004), POLY, 0, 0, 0);
  else { part(sideProf([[B2, .028], [B2 + .06, .03], [B2 + .1, .05], [B2 + .24, .05], [B2 + .27, .04], [B2 + .282, -.1], [B2 + .24, -.106], [B2 + .2, -.07], [B2 + .13, -.07], [B2 + .095, -.125], [B2 + .055, -.13], [B2 + .035, -.06], [B2, -.03]], .04,
    [[[B2 + .075, -.02], [B2 + .17, -.025], [B2 + .15, -.056], [B2 + .095, -.056]]], .009), P.fur, 0, 0, 0); // precision thumbhole stock with cheek riser
    part(sideProf([[B2 + .1, .051], [B2 + .235, .051], [B2 + .235, .058], [B2 + .1, .058]], .03, [], .003), RUBBER, 0, 0, 0);                          // cheek pad
    part(sideProf([[B2 + .282, .041], [B2 + .298, .041], [B2 + .298, -.104], [B2 + .282, -.1]], .042, [], .005), RUBBER, 0, 0, 0); }                 // butt pad
  // handguard with M-LOK through-slots (you can see the barrel through them), screws, end cap
  part(sideProf([[F, .036], [front, .036], [front, -.012], [front + .012, -.026], [F - .004, -.026], [F, -.02]], .046, [], .012), P.fur, 0, 0, 0);
  { const sl = []; for (let z = F - .03; z - .03 > front + .012; z -= .045) for (const y of [.012, -.0085]) sl.push(new RoundedBoxGeometry(.0466, .0075, .03, 2, .0035).translate(0, y, z - .015)); many(GUNDARK, sl); } // M-LOK slots
  for (const sx of [-1, 1]) for (const y of [.02, -.004]) pin(sx * .0232, y, F - .014, .0026, .002, GUNDARK);
  // top rail with teeth across receiver + handguard
  part(B(.022, .008, P.rec + P.hg - .01), RECV, 0, .04, -P.hg / 2);
  { const t = []; for (let z = B2 - .008; z > front + .008; z -= .01) t.push(new THREE.BoxGeometry(.026, .004, .005).translate(0, .046, z)); many(RECV, t); }
  // barrel (starts inside the handguard), flutes, muzzle device / suppressor
  const bl = P.bar + (att.barrel === 'long' ? .08 : att.barrel === 'short' ? -.04 : 0);
  part(C(P.br, P.br, bl + P.hg, 24), BARREL, 0, .012, F - (P.hg + bl) / 2, ROT); let mz = front - bl;
  if (P.flutes && bl > .1) many(GUNDARK, Array.from({ length: 6 }, (_, k) => { const a = k / 6 * Math.PI * 2; return new THREE.BoxGeometry(.0026, .0026, bl - .05).rotateZ(a).translate(Math.cos(a) * P.br, .012 + Math.sin(a) * P.br, front - bl / 2 + .005); }));
  g.userData.bareZ = front - P.bar; // the stock muzzle (a real model's barrel ends here, whatever barrel is chosen: fitAtts adds the long / short devices)
  if (att.barrel === 'supp') { tagged('att', () => { part(C(.02, .02, .16, 32), POLY, 0, .012, mz - .08, ROT); for (const zz of [-.004, -.156]) part(C(.0205, .0205, .008, 32), BARREL, 0, .012, mz + zz, ROT);
    many(GUNDARK, [1, 2, 3, 4].map(k => new THREE.TorusGeometry(.0202, .0008, 6, 32).translate(0, .012, mz - k * .03))); part(C(.006, .006, .003), GUNDARK, 0, .012, mz - .161, ROT); }, 'muzzle'); mz -= .16; }
  else if (att.barrel === 'comp') { tagged('att', () => { part(C(.015, .015, .05, 24), BARREL, 0, .012, mz - .025, ROT); many(GUNDARK, [0, 1, 2].map(i => new THREE.BoxGeometry(.008, .004, .006).translate(0, .026, mz - .012 - i * .012))); }, 'muzzle'); mz -= .05; }
  else if (P.brake) { part(C(.016, .016, .06, 24), BARREL, 0, .012, mz - .03, ROT); many(GUNDARK, [0, 1, 2].flatMap(i => [-1, 1].map(sx => new THREE.BoxGeometry(.004, .012, .007).translate(sx * .0145, .012, mz - .012 - i * .016)))); mz -= .06; }
  else { part(C(.011, .011, .05, 24), BARREL, 0, .012, mz - .025, ROT); many(GUNDARK, [0, 1, 2, 3].map(k => { const a = k / 4 * Math.PI * 2 + .4; return new THREE.BoxGeometry(.003, .003, .03).translate(Math.cos(a) * .0105, .012 + Math.sin(a) * .0105, mz - .035); })); part(C(.006, .006, .002), GUNDARK, 0, .012, mz - .0505, ROT); mz -= .05; }
  // magazine (moves during reloads): body, ribs, base plate
  const ext = att.mag === 'ext' ? 1.45 : att.mag === 'fast' ? .9 : 1, mag = magGroup(0, -.05, mz0), mgeo = (pts, w, mat = POLY, x = 0, bev = .006) => { const m = mesh(sideProf(pts, w, [], bev), mat); m.position.x = x; mag.add(m); };
  const ribs = (w, z0, z1, ys) => many(POLY, ys.map(y => new THREE.BoxGeometry(w, .0025, z1 - z0).translate(0, y, (z0 + z1) / 2)), mag);
  if (P.mag === 'curved') { const L = .19 * ext; mgeo([[.031, 0], [-.031, 0], ...qb([-.031, 0], [-.034, -L * .58], [-.058, -L]).slice(1), [-.05, -L - .01], ...qb([.004, -L - .008], [.03, -L * .52], [.031, 0]).slice(0, -1)], .023); mgeo([[-.06, -L - .002], [.006, -L], [.007, -L - .012], [-.058, -L - .014]], .027, RECV, 0, .0035); ribs(.0245, -.028, .028, [-.03, -.042]); }
  else if (P.mag === 'straight') { const L = .17 * ext; mgeo([[.02, 0], [-.02, 0], [-.024, -L], [.016, -L]], .02); mgeo([[-.026, -L], [.018, -L], [.018, -L - .01], [-.026, -L - .01]], .024, RECV, 0, .0035); ribs(.0215, -.018, .018, [-.03, -.045, -.06]); }
  else if (P.mag === 'box20') { const L = .12 * ext; mgeo([[.033, 0], [-.033, 0], ...qb([-.033, 0], [-.035, -L * .6], [-.046, -L]).slice(1), [.022, -L]], .027); ribs(.0285, -.03, .03, [-.028, -.04]); }
  else if (P.mag === 'short') { const L = .075 * ext; mgeo([[.033, 0], [-.033, 0], [-.035, -L], [.031, -L]], .026); mgeo([[-.037, -L], [.033, -L], [.033, -L - .008], [-.037, -L - .008]], .029, RECV, 0, .0035); }
  else { mgeo([[.06, .01], [-.06, .01], [-.06, -.1 * ext], [.06, -.1 * ext]], .09, POLY, -.025, .014); mgeo([[.05, .02], [-.05, .02], [-.05, .008], [.05, .008]], .03, RECV, .02, .0035); // LMG box + feed
    for (let i = 0; i < 6; i++) { const t = i / 5, x = -.045 + t * .028, y = .02 + Math.sin(t * Math.PI * .5) * .045, r = new THREE.Group(); r.position.set(x, y, 0); r.rotation.z = -t * .9; // ammo belt into the feed
      r.add(new THREE.Mesh(C(.0048, .0048, .04, 12).rotateX(ROT), BRASS), new THREE.Mesh(C(.0047, .0012, .016, 12).rotateX(ROT).translate(0, 0, -.028), COPPER), new THREE.Mesh(new THREE.BoxGeometry(.011, .003, .012), GUNMETAL)); mag.add(r); } }
  // charging handle / bolt
  if (P.bolt) { const bolt = new THREE.Group(); bolt.position.set(0, .02, B2 - .04); g.add(bolt); g.userData.ch = bolt;
    bolt.add(new THREE.Mesh(C(.009, .009, .09), CARRIER).rotateX(ROT)); const arm = new THREE.Mesh(C(.0035, .0035, .045), CARRIER); arm.position.set(.022, -.01, .025); arm.rotation.z = 1.1; bolt.add(arm);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(.0085, 16, 12), POLY); knob.position.set(.042, -.02, .025); bolt.add(knob); }
  else { const ch = new THREE.Group(); ch.position.set(0, .03, B2 + .004); ch.add(mesh(B(.012, .008, .03), RECV), mesh(B(.05, .008, .012), RECV).translateZ(.012)); g.add(ch); g.userData.ch = ch; }
  // LMG carry handle + bipods
  if (P.handle) { part(B(.016, .022, .12), POLY, 0, .065, mz0 - .02); for (const zz of [-.05, .05]) part(B(.012, .02, .01), RECV, 0, .05, mz0 - .02 + zz); }
  if (P.bipod) { for (const sx of [-1, 1]) { part(C(.0042, .0042, .17), BARREL, sx * .012, -.036, front + .1, ROT); part(C(.0062, .0062, .02), RUBBER, sx * .012, -.036, front + .19, ROT); }
    part(B(.03, .012, .02), RECV, 0, -.03, front + .016); }
  if (att.under === 'vgrip') tagged('att', () => part(sideProf([[.016, 0], [-.016, 0], [-.02, -.08], [.012, -.082]], .028, [], .008), POLY, 0, -.026, front + P.hg * .45), 'under');
  if (att.under === 'laser') tagged('att', () => { part(B(.024, .022, .055), RUBBER, 0, -.03, front + P.hg * .4); part(C(.006, .006, .004), LASER ??= new THREE.MeshStandardMaterial({ color: 0xff2a1a, emissive: 0xff2a1a, emissiveIntensity: 2 }), .005, -.03, front + P.hg * .4 - .028, ROT); }, 'under'); // a laser box, red lens forward
  if (att.under === 'agrip') tagged('att', () => part(sideProf([[.05, 0], [-.03, 0], [-.04, -.03], [.03, -.012]], .03, [], .005), POLY, 0, -.026, front + P.hg * .5), 'under');
  // sights: fixed scope (DMR / sniper), optic, or folding iron sights
  if (WEAPONS[wid].scope) tagged('scope', () => {
    const sy = wid === 'dmr' ? .062 : .098, so = wid === 'sr' ? .03 : .025; // (DMR: low on its real rail, the objective bell just clears it)
    part(C(.0155, .0155, .2, 32), RECV, 0, sy, -.01, ROT); part(C(.0155, so, .065, 32), RECV, 0, sy, -.14, ROT); part(C(.019, .0155, .05, 32), RECV, 0, sy, .115, ROT);
    part(new THREE.TorusGeometry(.0185, .0028, 8, 32), RUBBER, 0, sy, .14);                                                                       // eyepiece
    part(new THREE.CircleGeometry(so - .002, 32), OBJ, 0, sy, -.1735).rotation.y = Math.PI; part(new THREE.CircleGeometry(.016, 32), OBJ, 0, sy, .139);
    for (const [x, y, rz] of [[0, sy + .02, 0], [.02, sy, ROT]]) { const t = part(C(.0085, .0085, .024, 24), RECV, x, y, -.02); t.rotation.z = rz;
      many(GUNDARK, Array.from({ length: 16 }, (_, k) => { const a = k / 16 * Math.PI * 2; return new THREE.BoxGeometry(.0012, .016, .0012).translate(Math.cos(a) * .0086, .002, Math.sin(a) * .0086); }), t); } // knurled turrets
    const base = wid === 'dmr' ? .012 : .05; // ring feet: the DMR's real model has its rail at 1.2 cm (measured), the code-built receivers at 5 cm
    for (const zz of wid === 'dmr' ? [-.08, 0] : [-.06, .045]) { part(C(.019, .019, .014, 32), RECV, 0, sy, zz, ROT); part(B(.014, sy - base, .014), RECV, 0, (sy + base) / 2, zz); pin(.018, sy - .012, zz, .0022, .004, GUNDARK); } // (DMR: both rings over its rail)
    g.userData.sightY = sy;
  }); else if (att.optic === 'reddot' || att.optic === 'holo') tagged('att', () => addOptic(.05, .01), 'optic');
  else {
    const iy = .074; // rear aperture + front post on the sight line
    part(B(.022, .012, .02), RECV, 0, .054, B2 - .025); for (const sx of [-1, 1]) part(B(.004, .022, .012), RECV, sx * .009, .066, B2 - .025);
    part(new THREE.TorusGeometry(.0038, .0016, 8, 16), RECV, 0, iy, B2 - .025);
    part(B(.022, .012, .016), RECV, 0, .054, front + .02); for (const sx of [-1, 1]) part(B(.003, .026, .01), RECV, sx * .009, .068, front + .02);
    part(B(.0028, .022, .004), RECV, 0, iy - .009, front + .02); g.userData.sightY = iy + .002;
  }
  const sy = g.userData.sightY;
  Object.assign(g.userData, { muzzle: new V3(0, .012, mz), len: -mz + .1, chZ: g.userData.ch.position.z, hipRot,
    pose: { hip: [.16, -.09, -.38], ads: [0, -sy, WEAPONS[wid].scope ? -.4 : -.47], sprint: [.14, -.25, -.44] },
    glove: [[.01, -.1, P.stock === 'precision' ? B2 + .085 : gz + .035], [-.01, -.045, front + P.hg * .45]] });
  return g;
}
