// Aiming and shooting (ray cast from the camera).
import * as THREE from 'three';
import { cars } from '../actors/cars.js';
import { npcs } from '../actors/people.js';
import { noise, tone } from '../audio/sound.js';
import { gunshot } from '../game/update.js';
import { gun, player } from './player.js';
import { crime } from '../police/wanted.js';
import { burst, scare, tracer } from '../render/effects.js';
import { camera } from '../render/scene.js';
import { buildings } from '../world/city.js';

// ---- shooting ----
const ray = new THREE.Raycaster(); ray.far = 160;
export const center = new THREE.Vector2(0, 0), tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
function entOf(o) { while (o && !o.userData.ent) o = o.parent; return o?.userData.ent; }
export function shoot() {
  ray.setFromCamera(center, camera);
  const targets = buildings.concat(npcs.filter(n => !n.dead).map(n => n.mesh), cars.map(c => c.mesh));
  const camToPlayer = camera.position.distanceTo(player.position);
  const hit = ray.intersectObjects(targets, true).find(h => h.distance > camToPlayer);
  const end = hit ? hit.point : ray.ray.at(160, new THREE.Vector3());
  gun.getWorldPosition(tmp); tracer(tmp.clone(), end); gunshot();
  scare(player.position, 35);
  if (npcs.some(n => !n.dead && n.mesh.position.distanceTo(player.position) < 35)) crime(.04); // someone saw you shoot
  const ent = hit && entOf(hit.object);
  if (!ent) { if (hit) { burst(hit.point, 0xcccccc, 5, 3); noise(.05, { freq: 4000, type: 'highpass', vol: .06, delay: .04 }); } return; }
  if (ent.type === 'npc') { ent.dead = true; crime(ent.cop ? 1.5 : 1); burst(hit.point, 0xff4060, 10, 4); tone(220, .2, { to: 110, type: 'triangle', vol: .1 }); }
  if (ent.type === 'car' && !ent.dead) {
    burst(hit.point, 0xffd080, 6, 4); tone(1500, .06, { type: 'square', vol: .04 });
    if (--ent.hp <= 0) { ent.dead = true; crime(ent.police ? 2 : 1); ent.police = false; ent.speed = 0; ent.bodyMat.color.set(0x1a1a1a); noise(1.8, { freq: 1200, to: 50, vol: .75 }); tone(60, 1.2, { to: 28, vol: .5 }); burst(ent.mesh.position.clone().setY(1.5), 0xff7a1a, 40, 10); }
  }
}
