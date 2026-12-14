// Every name the game's code uses must be declared, imported or a browser/JS global: a name left behind by a removed
// feature only throws when that line runs (a stray `bu` once broke every shot), so it is caught here instead.  npm test
// Parser: rollup's, which ships with vite (no linter needed). Scope rules: var/function hoisting, block-scoped let/const/class,
// parameters and patterns (only defaults and computed keys are uses), labels, member and object keys skipped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseAst } from 'rollup/parseAst';

const GLOBALS = new Set(`globalThis window self document navigator location history screen localStorage sessionStorage indexedDB caches crypto
  performance console alert confirm prompt open close setTimeout clearTimeout setInterval clearInterval requestAnimationFrame cancelAnimationFrame
  queueMicrotask structuredClone atob btoa fetch addEventListener removeEventListener dispatchEvent getComputedStyle matchMedia scrollTo
  innerWidth innerHeight devicePixelRatio visualViewport URL URLSearchParams Blob File FileReader FormData Response DecompressionStream Request Headers AbortController
  Image Audio AudioContext OfflineAudioContext AudioBuffer HTMLElement HTMLCanvasElement HTMLInputElement HTMLTextAreaElement Element Node
  Event KeyboardEvent MouseEvent PointerEvent CustomEvent MutationObserver ResizeObserver IntersectionObserver ImageData OffscreenCanvas
  createImageBitmap DOMParser XMLHttpRequest WebSocket RTCPeerConnection Worker TextDecoder TextEncoder WebAssembly
  Math JSON Object Array Number String Boolean Symbol BigInt Date RegExp Map Set WeakMap WeakSet WeakRef Promise Proxy Reflect Intl
  Error TypeError RangeError SyntaxError ReferenceError AggregateError ArrayBuffer SharedArrayBuffer DataView Float32Array Float64Array
  Int8Array Int16Array Int32Array Uint8Array Uint8ClampedArray Uint16Array Uint32Array BigInt64Array BigUint64Array
  Infinity NaN undefined isNaN isFinite parseInt parseFloat encodeURIComponent decodeURIComponent encodeURI decodeURI`.split(/\s+/));

export function undefinedNames(src) {
  const bad = [], line = i => src.slice(0, i).split('\n').length;
  const ref = (id, sc) => { if (!sc.some(s => s.has(id.name)) && !GLOBALS.has(id.name)) bad.push(`${id.name} (line ${line(id.start)})`); };
  const declare = (p, set) => { // the names a binding pattern introduces
    if (!p) return;
    if (p.type === 'Identifier') set.add(p.name);
    else if (p.type === 'ObjectPattern') for (const q of p.properties) declare(q.type === 'RestElement' ? q.argument : q.value, set);
    else if (p.type === 'ArrayPattern') for (const e of p.elements) declare(e, set);
    else if (p.type === 'RestElement') declare(p.argument, set);
    else if (p.type === 'AssignmentPattern') declare(p.left, set);
  };
  const kids = n => Object.entries(n).flatMap(([k, v]) => k === 'type' ? [] : Array.isArray(v) ? v : [v]).filter(c => c && typeof c.type === 'string');
  const hoist = (n, set) => { // var declarations up to the enclosing function
    if (/Function/.test(n.type)) return;
    if (n.type === 'VariableDeclaration' && n.kind === 'var') n.declarations.forEach(d => declare(d.id, set));
    kids(n).forEach(c => hoist(c, set));
  };
  const lexical = (stmts, set) => { for (const s0 of stmts) { const s = s0.declaration || s0; // (export const / function / class)
    if (s.type === 'VariableDeclaration' && s.kind !== 'var') s.declarations.forEach(d => declare(d.id, set));
    else if ((s.type === 'FunctionDeclaration' || s.type === 'ClassDeclaration') && s.id) set.add(s.id.name);
    else if (s.type === 'ImportDeclaration') s.specifiers.forEach(x => set.add(x.local.name)); } };
  const pattern = (p, sc, uses) => { // a binding (uses = false) or assignment target (uses = true): defaults and computed keys are uses either way
    if (!p) return;
    if (p.type === 'Identifier') { if (uses) ref(p, sc); }
    else if (p.type === 'AssignmentPattern') { pattern(p.left, sc, uses); walk(p.right, sc); }
    else if (p.type === 'ObjectPattern') for (const q of p.properties) { if (q.type === 'RestElement') pattern(q.argument, sc, uses); else { if (q.computed) walk(q.key, sc); pattern(q.value, sc, uses); } }
    else if (p.type === 'ArrayPattern') p.elements.forEach(e => pattern(e, sc, uses));
    else if (p.type === 'RestElement') pattern(p.argument, sc, uses);
    else walk(p, sc); // a member expression target
  };
  function walk(n, sc) {
    if (!n || typeof n.type !== 'string') return;
    const inner = (set, then) => then([set, ...sc]);
    switch (n.type) {
      case 'Identifier': return ref(n, sc);
      case 'Program': { const s = new Set(); hoist(n, s); lexical(n.body, s); return inner(s, c => n.body.forEach(x => walk(x, c))); }
      case 'FunctionDeclaration': case 'FunctionExpression': case 'ArrowFunctionExpression': {
        const s = new Set(n.type === 'ArrowFunctionExpression' ? [] : ['arguments']); if (n.type === 'FunctionExpression' && n.id) s.add(n.id.name);
        n.params.forEach(p => declare(p, s)); const block = n.body.type === 'BlockStatement'; if (block) { hoist(n.body, s); lexical(n.body.body, s); }
        return inner(s, c => { n.params.forEach(p => pattern(p, c, false)); block ? n.body.body.forEach(x => walk(x, c)) : walk(n.body, c); });
      }
      case 'BlockStatement': case 'StaticBlock': { const s = new Set(); lexical(n.body, s); return inner(s, c => n.body.forEach(x => walk(x, c))); }
      case 'SwitchStatement': { walk(n.discriminant, sc); const s = new Set(); n.cases.forEach(k => lexical(k.consequent, s)); return inner(s, c => n.cases.forEach(k => { walk(k.test, c); k.consequent.forEach(x => walk(x, c)); })); }
      case 'ForStatement': case 'ForInStatement': case 'ForOfStatement': { const s = new Set(), d = n.init || n.left;
        if (d?.type === 'VariableDeclaration' && d.kind !== 'var') d.declarations.forEach(x => declare(x.id, s));
        return inner(s, c => { for (const k of ['init', 'test', 'update', 'right', 'body']) walk(n[k], c); if (n.left) n.left.type === 'VariableDeclaration' ? walk(n.left, c) : pattern(n.left, c, true); }); }
      case 'CatchClause': { const s = new Set(); declare(n.param, s); return inner(s, c => { pattern(n.param, c, false); walk(n.body, c); }); }
      case 'ClassDeclaration': case 'ClassExpression': { const s = new Set(n.id ? [n.id.name] : []); return inner(s, c => { walk(n.superClass, c); walk(n.body, c); }); }
      case 'VariableDeclarator': pattern(n.id, sc, false); return walk(n.init, sc);
      case 'AssignmentExpression': pattern(n.left, sc, true); return walk(n.right, sc);
      case 'MemberExpression': walk(n.object, sc); if (n.computed) walk(n.property, sc); return;
      case 'Property': case 'MethodDefinition': case 'PropertyDefinition': if (n.computed) walk(n.key, sc); return walk(n.value, sc);
      case 'LabeledStatement': return walk(n.body, sc);
      case 'UnaryExpression': if (n.operator === 'typeof' && n.argument.type === 'Identifier') return; break; // typeof probes an optional global
      case 'ExportNamedDeclaration': if (n.declaration) return walk(n.declaration, sc); if (!n.source) n.specifiers.forEach(x => ref(x.local, sc)); return;
      case 'BreakStatement': case 'ContinueStatement': case 'ImportDeclaration': case 'ExportAllDeclaration': case 'MetaProperty': return;
    }
    kids(n).forEach(c => walk(c, sc));
  }
  walk(parseAst(src), []);
  return bad;
}

const files = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.js') ? [join(dir, e.name)] : []);

test('the checker finds an undeclared name and passes declared ones', () => {
  assert.deepEqual(undefinedNames('export function f() { const mz = 1; if (bu) bu.kick = 1; return mz; }'), ['bu (line 1)', 'bu (line 1)']);
  assert.deepEqual(undefinedNames(`import { a } from 'x'; var h; function g({ p = a, q: [r] }, ...s) { for (const k of s) h = k + p + r; try { lbl: for (;;) break lbl; } catch ({ message }) { return message; }
    class C { #x = 1; static y = C; m() { return this.#x + arguments.length; } } return { a, [h]: typeof maybe, z: new C().m() }; } export { g as default };`), []);
  assert.deepEqual(undefinedNames('let a = 1; a = b; ({ c: d.e } = {}); [f] = [];'), ['b (line 1)', 'd (line 1)', 'f (line 1)']);
});

test('no undeclared names in the game code', () => {
  const found = files('src').flatMap(f => undefinedNames(readFileSync(f, 'utf8')).map(x => `${f}: ${x}`));
  assert.deepEqual(found, []);
});
