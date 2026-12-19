/** Олег 13.10 (15): все эмодзи интерфейса показываются значками «Ампир» (assets/icons/empire, нарисованы Gemini).
 *  Эмодзи в коде и в тексте узла остаются как были (textContent не меняется), поверх рисуется картинка.
 *  Новый значок: строка в MAP + картинка <имя>.webp. Вернуть эмодзи: убрать импорт этого файла из boot.ts. */
const MAP: Record<string, string> = {
  '👑': 'crown', '🔒': 'lock', '🔓': 'unlock', '🔑': 'key', '🪙': 'coin', '💰': 'purse', '👛': 'purse', '💳': 'purse', '📦': 'crate', '🧰': 'chest', '🎁': 'gift', '🛒': 'wagon',
  '⚔': 'swords', '🗡': 'sword', '🔪': 'dagger', '🏹': 'bow', '🪓': 'axe', '🔮': 'orb', '🪄': 'staff', '🛡': 'shield', '⛨': 'shield', '🐣': 'shield', '🎯': 'target',
  '🔫': 'musket', '💣': 'cannon', '🚂': 'loco', '🚙': 'car',
  '✅': 'check', '⬜': 'box', '⛔': 'forbid', '⚠': 'warn', '❗': 'warn',
  '🏰': 'models', '🏯': 'fort', '🗼': 'tower', '⛪': 'church', '⛰': 'mountain', '⚜': 'lily', '🏛': 'home', '🏠': 'house', '🏡': 'house', '🛖': 'hut', '🏕': 'hut',
  '🏚': 'granary', '🏭': 'factory', '🏪': 'market', '⚖': 'market', '📈': 'market', '📉': 'market', '🌬': 'mill', '🧱': 'wall', '🌉': 'bridge', '🎈': 'airship',
  '♨': 'steam', '🛤': 'rails', '🏗': 'build', '🛠': 'build', '🔨': 'hammer', '🪚': 'saw', '⛏': 'pickaxe', '⚙': 'gear', '🛞': 'gear', '🎚': 'gear',
  '🔵': 'dome', '🟣': 'dome', '🟢': 'dome', '⚪': 'dome',
  '🪵': 'logs', '🌲': 'pine', '🌳': 'tree', '🌿': 'leaf', '🍃': 'leaf', '🌸': 'flower', '🌾': 'wheat', '🪨': 'stone', '🍖': 'food', '🥖': 'bread', '⛓': 'chain', '🔗': 'chain',
  '⚫': 'coal', '🧂': 'salt', '🟡': 'sulfur', '💥': 'powder', '🔩': 'ingot', '🛢': 'barrel', '🟤': 'tar', '🔥': 'flame', '☄': 'flame', '⛽': 'canister', '💧': 'drop', '🩸': 'drop',
  '🐎': 'horse', '🐴': 'horse', '🏇': 'rider', '🐉': 'dragon', '🐺': 'wolf', '🦊': 'fox', '🐻': 'bear', '🦌': 'deer', '🐔': 'chicken', '🐄': 'cow', '🦅': 'eagle', '🐾': 'paw',
  '☠': 'skull', '💀': 'skull', '⚰': 'coffin', '❤': 'heart', '🖤': 'heartempty', '🫀': 'stamina', '💪': 'strength', '🤸': 'agility', '🦘': 'agility', '🏃': 'run', '🧎': 'crouch',
  '✋': 'hand', '🤝': 'handshake', '👁': 'eye', '👷': 'people', '👥': 'people', '👶': 'cradle', '🧍': 'hero', '👤': 'hero', '🧙': 'wizard',
  '🎒': 'inv', '👕': 'skin', '🧥': 'skin', '🎽': 'skin', '🎭': 'skin', '👢': 'boot', '👟': 'boot', '📿': 'amulet', '🪑': 'saddle', '🧲': 'horseshoe', '🎨': 'palette',
  '⚡': 'energy', '✨': 'spark', '💫': 'spark', '🌟': 'spark', '⭐': 'level', '💎': 'perks', '💠': 'perks', '🎲': 'dice', '🌀': 'spiral', '🧪': 'flask', '🕯': 'candle',
  '📜': 'era', '📖': 'log', '📋': 'quest', '🃏': 'card', '🎫': 'ticket', '🎟': 'ticket', '✉': 'mail', '💬': 'chat', '🪧': 'sign', '🏳': 'flag', '🏁': 'flag',
  '🥇': 'medal', '🥈': 'medal', '🥉': 'medal', '🏆': 'cup', '⭕': 'ring',
  '📍': 'pin', '🗺': 'land', '🌍': 'map', '🧭': 'compass', '🏝': 'isle', '🌊': 'wave', '🕳': 'cave', '🚪': 'door', '⚓': 'fleet', '⛵': 'sail', '🛶': 'boat', '🚣': 'boat', '🚢': 'ship', '🏴‍☠': 'ship',
  '☀': 'sun', '🌙': 'moon', '🌕': 'moon', '😴': 'moon', '🌗': 'daynight', '🛏': 'bed', '⏳': 'hourglass', '⏱': 'clock', '🔍': 'zoomin', '🔭': 'spyglass',
  '⬆': 'arrow', '⬇': 'arrow r180', '⬅': 'arrow r270', '➡': 'arrow r90',
  '🍽': 'hunger', '🍲': 'ration', '🧑‍🌾': 'worker1', '🧑‍🔧': 'worker2', '🧔': 'worker3', '🧳': 'leave',   // FOOD 20.11: голод, паёк, разряды рабочих, ушли (Gemini)
  '🗜': 'ballista', '🔱': 'spear', '👹': 'demon', '💘': 'heartspear',   // S2FULL 23.11: Пронзатель, копьё, огромный Сурмаг, сердце (Gemini)
  '🧶': 'pelt',   // HIDE-ALL 28.11 (Дрон): шкура с волка, оленя, медведя (Gemini)
  '🟫': 'hide1', '🟧': 'hide2', '🟥': 'hide3', '🟪': 'hide4',   // BQ 20.11: кожа I–IV (Gemini)
  '🎮': 'gamepad', '🕹': 'gamepad', '🔊': 'sound', '🔉': 'sound', '🔈': 'sound', '🔇': 'mute', '🎵': 'note', '🎙': 'sound', '🎤': 'sound',
};
const URL_BASE = 'assets/icons/empire/';
const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const RE = new RegExp('(' + Object.keys(MAP).sort((a, b) => b.length - a.length).map((k) => Array.from(k).map(esc).join('\\uFE0F?')).join('|') + ')\\uFE0F?', 'u');
const SKIP = /^(SCRIPT|STYLE|TEXTAREA|INPUT|SELECT|OPTION|TITLE|NOSCRIPT)$/;
const keyOf = (s: string): string => s.replace(/️/g, '');

/** Картинка значка для рисования на canvas (карта, метки): null, пока не загружена или значка для эмодзи нет. */
const imgs = new Map<string, HTMLImageElement>();
export function emojiImg(emoji: string): HTMLImageElement | null {
  const name = (MAP[keyOf(emoji)] || '').split(' ')[0];
  if (!name) return null;
  let im = imgs.get(name);
  if (!im) { im = new Image(); im.src = URL_BASE + name + '.webp'; imgs.set(name, im); }
  return im.complete && im.naturalWidth > 0 ? im : null;
}

function wrap(node: Text): void {
  let cur: Text | null = node;
  for (let guard = 0; cur && guard < 64; guard++) {
    const p: Node | null = cur.parentNode;
    if (!p || p.nodeType !== 1) return;
    const el = p as Element;
    if (SKIP.test(el.tagName) || el.classList.contains('emi') || (el as HTMLElement).isContentEditable || el.namespaceURI !== 'http://www.w3.org/1999/xhtml') return;
    const m = RE.exec(cur.data);
    if (!m) return;
    const mid: Text = m.index > 0 ? cur.splitText(m.index) : cur;
    const rest: Text | null = mid.data.length > m[0].length ? mid.splitText(m[0].length) : null;
    const sp = document.createElement('span');
    sp.className = 'emi emi-' + MAP[keyOf(m[0])]!.replace(' ', ' emi-');
    sp.setAttribute('aria-hidden', 'true');
    el.insertBefore(sp, mid);
    sp.appendChild(mid);
    cur = rest;
  }
}
function scan(root: Node): void {
  if (root.nodeType === 3) { wrap(root as Text); return; }
  if (root.nodeType !== 1) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const list: Text[] = [];
  for (let n = w.nextNode(); n; n = w.nextNode()) if (RE.test((n as Text).data)) list.push(n as Text);
  for (const n of list) wrap(n);
}

function start(): void {
  const names = Array.from(new Set(Object.values(MAP).map((v) => v.split(' ')[0]!)));
  const st = document.createElement('style');
  st.textContent = `.emi{display:inline-block!important;width:1.3em!important;height:1.3em!important;min-width:0;padding:0!important;vertical-align:-0.3em;line-height:1.3em;overflow:hidden!important;white-space:nowrap!important;text-indent:3em!important;color:transparent!important;text-shadow:none!important;
  background:#1c140b center/cover no-repeat;border-radius:27%;box-shadow:0 0 0 1px rgba(201,162,74,.8),0 1px 2px rgba(0,0,0,.5);font-style:normal;user-select:none;-webkit-user-select:none;pointer-events:none;flex:none}
.emi+.emi{margin-left:.12em}#kg-citadel .emi{background-image:url(${URL_BASE}citadel.webp);width:1.5em!important;height:1.5em!important}/* Claude 22.10: значки острова */.emi-r90{transform:rotate(90deg)}.emi-r180{transform:rotate(180deg)}.emi-r270{transform:rotate(270deg)}
` + names.map((n) => `.emi-${n}{background-image:url(${URL_BASE}${n}.webp)}`).join('\n');
  document.head.appendChild(st);
  scan(document.body);
  new MutationObserver((recs) => {
    for (const r of recs) {
      if (r.type === 'characterData') { if (r.target.nodeType === 3) wrap(r.target as Text); }
      else r.addedNodes.forEach((n) => { if (n.isConnected) scan(n); });
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
}
try { if (document.body) start(); else document.addEventListener('DOMContentLoaded', start); } catch { /* значки необязательны: при сбое остаются эмодзи */ }
