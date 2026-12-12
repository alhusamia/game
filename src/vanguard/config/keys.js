// Key bindings: the game reads each action's default key (CS:GO layout); a key the player bound in Settings is translated to it on the way in.
import { S } from '../core/settings.js';

export const ACTIONS = [
  ['fire', 'Fire', 'Mouse0'], ['aim', 'Aim down sights', 'Mouse2'],
  ['fwd', 'Move forward', 'KeyW'], ['back', 'Move back', 'KeyS'], ['left', 'Move left', 'KeyA'], ['right', 'Move right', 'KeyD'],
  ['jump', 'Jump', 'Space'], ['crouch', 'Crouch / slide', 'KeyC'], ['walk', 'Walk (quiet)', 'ShiftLeft', 'ShiftRight'], ['sprint', 'Sprint', 'AltLeft', 'AltRight'],
  ['reload', 'Reload', 'KeyR'], ['use', 'Plant / defuse / throw back', 'KeyE'], ['inspect', 'Inspect weapon', 'KeyF'], ['swap', 'Swap weapon', 'KeyQ'], ['swap2', 'Swap weapon (2nd)', 'WheelUp', 'WheelDown'],
  ['primary', 'Primary weapon', 'Digit1'], ['secondary', 'Pistol', 'Digit2'], ['knife', 'Knife', 'Digit3'], ['frag', 'Frag grenade', 'Digit4'], ['smoke', 'Smoke grenade', 'Digit5'],
  ['mute', 'Mute sound', 'KeyM'], ['hideHud', 'Hide HUD', 'KeyU'], ['bigMap', 'Big map (hold)', 'KeyG'], ['ks1', 'Killstreak 1', 'Digit6'], ['ks2', 'Killstreak 2', 'Digit7'], ['ks3', 'Killstreak 3', 'Digit8'], ['board', 'Scoreboard', 'Tab'], ['ping', 'Ping (mark a spot on your team’s minimap)', 'KeyZ'], ['chat', 'Quick chat (then 1–4)', 'KeyV'], ['nvg', 'Night vision (with Night on)', 'KeyH'], ['spray', 'Spray your tag', 'KeyT'],
  ['rangeGun', 'Firing Range: next gun', 'KeyB'], ['rangeSupp', 'Firing Range: suppressor', 'KeyN'], ['rangeDrill', 'Firing Range: aim drill', 'KeyT'], ['rangeDrillType', 'Firing Range: drill type', 'KeyY'],
].map(([id, label, ...def]) => ({ id, label, def }));

// keys the browser keeps for itself (Ctrl+W / Cmd+W close the tab, F5 reloads, Esc frees the mouse): never bindable
export const refused = code => /^(Control|Meta)(Left|Right)$|^Escape$|^F\d+$/.test(code);
export const boundTo = a => S.keys?.[a.id] ? [S.keys[a.id]] : a.def;
// a pressed key → the code the game reads: its action's default key; a default key moved off its action → null (does nothing); any other key passes through
export function mapKey(code) {
  for (const a of ACTIONS) if (boundTo(a).includes(code)) return a.def.includes(code) ? code : a.def[0];
  return ACTIONS.some(a => a.def.includes(code)) ? null : code;
}
const NAMES = { Space: 'Space', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', CapsLock: 'Caps', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', MetaLeft: 'Cmd', MetaRight: 'Cmd', Mouse0: 'Left click', Mouse1: 'Middle click', Mouse2: 'Right click', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5', WheelUp: 'Wheel up', WheelDown: 'Wheel down' }; // mouse buttons are 'Mouse' + MouseEvent.button
export const keyName = code => NAMES[code] ?? (code.startsWith('Arrow') ? code.slice(5) : code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ').replace(/^(Shift|Alt)(Left|Right)$/, '$1'));
export const shownKey = a => S.keys?.[a.id] ? keyName(S.keys[a.id]) : a.def.includes('WheelDown') ? 'Wheel' : keyName(a.def[0]); // (both wheel directions by default)
export const keyOf = id => shownKey(ACTIONS.find(a => a.id === id)); // for hints: "Press R to reload"
// bind `code` to action `id`; an action that had that key takes this one's old key (a swap, so nothing is left without a key)
export function bindKey(id, code) {
  const keys = { ...S.keys }, a = ACTIONS.find(x => x.id === id), old = boundTo(a)[0];
  for (const o of ACTIONS) if (o !== a && boundTo(o).includes(code)) keys[o.id] = old;
  keys[id] = code;
  for (const o of ACTIONS) if (keys[o.id] && o.def.includes(keys[o.id])) delete keys[o.id]; // back on a default key: store nothing
  S.keys = keys;
}
