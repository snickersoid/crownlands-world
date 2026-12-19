/**
 * ENCHFX 11.11 (Дрон: «заточку красочнее, эффектнее; звук удачи и звук неудачи»): ковка, вспышка и звук результата.
 * Общий для окна заточки (shop-grades-ui.ts) и заточки вещей из сумки (kingdoms.ts). Только показ: бросок — на сервере.
 * Звук: удары молота — assets/cit-sfx/hammer_*.mp3 (CC0), аккорд удачи и «срыв» неудачи — синтез Web Audio.
 * Свой AudioContext: глушится тумблером «🔊 Звуки» и общей громкостью через подмену destination в audio/sfx.ts.
 */
import { haptic as hapticTg } from './ui/apple-polish';
let ctx: AudioContext | null = null;
const bufs = new Map<string, AudioBuffer | null>();
function ac(): AudioContext | null {
  try {
    if (!ctx) { const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext; if (!AC) return null; ctx = new AC(); }
    if (ctx.state !== 'running') void ctx.resume().catch(() => undefined);
    return ctx;
  } catch { return null; }
}
function load(name: string): void {
  const c = ac(); if (!c || bufs.has(name)) return;
  bufs.set(name, null);
  void fetch('assets/cit-sfx/' + name).then((r) => r.arrayBuffer()).then((b) => c.decodeAudioData(b)).then((b) => { bufs.set(name, b); }).catch(() => { bufs.delete(name); });
}
function file(name: string, vol = 0.8, rate = 1): void {
  const c = ac(), b = bufs.get(name); if (!c) return;
  if (!b) { load(name); return; }
  const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = vol;
  s.connect(g).connect(c.destination); s.start();
}
function tone(f0: number, f1: number, t0: number, dur: number, vol: number, type: OscillatorType = 'sine'): void {
  const c = ac(); if (!c) return;
  const t = c.currentTime + t0, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + 0.05);
}
function noise(t0: number, dur: number, vol: number, f: number, q = 1, type: BiquadFilterType = 'bandpass'): void {
  const c = ac(); if (!c) return;
  const n = Math.floor(c.sampleRate * dur), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + t0;
  s.buffer = b; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = vol;
  s.connect(fl).connect(g).connect(c.destination); s.start(t);
}
const HAM = ['hammer_1.mp3', 'hammer_2.mp3', 'hammer_3.mp3', 'hammer_4.mp3'];
/** Подгрузить звуки заранее (при открытии окна заточки / режима заточки). */
export function enchFxPrep(): void { for (const h of HAM) load(h); load('hiss.mp3'); load('coins_0.mp3'); }
function sndWin(): void {
  file('coins_0.mp3', 0.55);
  [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => { tone(f, f, i * 0.07, 0.9, 0.16, 'triangle'); tone(f * 2, f * 2, i * 0.07 + 0.01, 0.5, 0.04); });
  tone(1046.5, 2093, 0.38, 0.9, 0.05);
  noise(0.3, 1.1, 0.18, 7000, 0.7, 'highpass');   // звон-шорох искр
}
function sndFail(): void {
  file('hiss.mp3', 0.7);
  noise(0, 0.35, 0.6, 180, 0.8, 'lowpass');       // глухой удар
  tone(330, 110, 0.05, 0.7, 0.18, 'sawtooth');
  tone(311, 98, 0.1, 0.8, 0.12, 'sawtooth');
  noise(0.06, 0.25, 0.35, 3200, 4);               // треск
}
function haptic(k: 'success' | 'error' | 'heavy'): void { hapticTg(k); }   // APL-UI 27.11: общая обёртка ui/apple-polish

const CSS = `
.efx{position:fixed;inset:0;z-index:10090;pointer-events:none;overflow:hidden;display:flex;align-items:center;justify-content:center}
.efx-fl{position:absolute;inset:0;animation:efxFl 1.1s ease-out forwards}
.efx.win .efx-fl{background:radial-gradient(circle at 50% 50%,rgba(255,250,215,.95),rgba(255,206,74,.55) 25%,rgba(255,170,40,.12) 55%,transparent 75%)}
.efx.fail .efx-fl{background:radial-gradient(circle at 50% 50%,rgba(255,90,60,.7),rgba(150,20,10,.45) 40%,rgba(0,0,0,.35) 80%)}
.efx-ray{position:absolute;width:150vmax;height:150vmax;left:50%;top:50%;margin:-75vmax 0 0 -75vmax;background:repeating-conic-gradient(rgba(255,226,120,.38) 0 7deg,transparent 7deg 22deg);-webkit-mask:radial-gradient(circle,#000 0,rgba(0,0,0,.6) 20%,transparent 45%);mask:radial-gradient(circle,#000 0,rgba(0,0,0,.6) 20%,transparent 45%);animation:efxRay 2.2s ease-out forwards}
.efx-ring{position:absolute;left:50%;top:50%;width:40px;height:40px;margin:-20px 0 0 -20px;border-radius:50%;border:4px solid #ffe27a;box-shadow:0 0 18px #ffd84a,inset 0 0 14px #ffd84a;animation:efxRing .9s ease-out forwards}
.efx.fail .efx-ring{border-color:#ff6a4a;box-shadow:0 0 18px #e0413a,inset 0 0 14px #e0413a}
.efx-p{position:absolute;left:50%;top:50%;width:var(--s);height:var(--s);margin:calc(var(--s) / -2) 0 0 calc(var(--s) / -2);border-radius:50%;background:var(--c);box-shadow:0 0 8px var(--c),0 0 16px var(--c);animation:efxP var(--d) cubic-bezier(.1,.7,.3,1) var(--w) forwards;opacity:0}
.efx-st{position:absolute;left:50%;top:50%;font-size:var(--s);line-height:1;margin:-.5em 0 0 -.5em;color:#fff6c0;text-shadow:0 0 10px #ffd84a;animation:efxP var(--d) ease-out var(--w) forwards;opacity:0}
.efx-sm{position:absolute;left:50%;top:50%;width:var(--s);height:var(--s);margin:calc(var(--s) / -2) 0 0 calc(var(--s) / -2);border-radius:50%;background:radial-gradient(circle,rgba(40,30,25,.75),transparent 70%);animation:efxSm var(--d) ease-out var(--w) forwards;opacity:0}
.efx-tx{position:relative;font:900 64px 'Forum',Georgia,serif;letter-spacing:2px;animation:efxTx 1.9s cubic-bezier(.2,1.5,.4,1) forwards}
.efx.win .efx-tx{color:#fff3b0;text-shadow:0 0 6px #fff,0 0 18px #ffd84a,0 0 40px #ff9d2a,0 3px 0 #8a5a10}
.efx.fail .efx-tx{color:#ffb0a0;text-shadow:0 0 14px #e0413a,0 0 34px #8a1a10,0 3px 0 #3a0a05;animation:efxTxF 1.9s ease-out forwards}
.efx-tx small{display:block;font-size:20px;letter-spacing:1px;text-align:center}
.efx-cr{position:absolute;left:50%;top:50%;width:min(80vw,360px);height:min(80vw,360px);transform:translate(-50%,-50%);animation:efxCr 1.8s ease-out forwards}
.efx-cr path{fill:none;stroke:#ffcfb8;stroke-width:3;stroke-linecap:round;filter:drop-shadow(0 0 4px #e0413a);stroke-dasharray:300;stroke-dashoffset:300;animation:efxDash .35s ease-out forwards}
.efx-shk{animation:efxShk .55s}
.efx-forge{position:fixed;inset:0;z-index:10090;pointer-events:none}
@keyframes efxFl{0%{opacity:0}12%{opacity:1}100%{opacity:0}}
@keyframes efxRay{0%{opacity:0;transform:rotate(0) scale(.4)}20%{opacity:1}100%{opacity:0;transform:rotate(70deg) scale(1.15)}}
@keyframes efxRing{0%{transform:scale(.2);opacity:1}100%{transform:scale(14);opacity:0}}
@keyframes efxP{0%{opacity:1;transform:translate(0,0) scale(1)}70%{opacity:1}100%{opacity:0;transform:translate(var(--x),var(--y)) scale(.3)}}
@keyframes efxSm{0%{opacity:0;transform:translate(0,0) scale(.3)}25%{opacity:1}100%{opacity:0;transform:translate(var(--x),var(--y)) scale(1.6)}}
@keyframes efxTx{0%{transform:scale(.2);opacity:0}25%{transform:scale(1.25);opacity:1}40%{transform:scale(1)}80%{opacity:1}100%{transform:scale(1.08) translateY(-30px);opacity:0}}
@keyframes efxTxF{0%{transform:scale(1.6);opacity:0}15%{transform:scale(1);opacity:1}25%,45%{transform:translateX(-6px)}35%,55%{transform:translateX(6px)}80%{opacity:1}100%{transform:translateY(24px);opacity:0}}
@keyframes efxCr{0%,70%{opacity:1}100%{opacity:0}}
@keyframes efxDash{to{stroke-dashoffset:0}}
@keyframes efxShk{0%,100%{transform:translate(0,0)}15%{transform:translate(-10px,4px) rotate(-1deg)}30%{transform:translate(9px,-4px) rotate(1deg)}45%{transform:translate(-7px,3px)}60%{transform:translate(6px,-2px)}80%{transform:translate(-3px,1px)}}
`;
let cssOn = false;
function css(): void { if (cssOn) return; cssOn = true; const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); }
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
function burst(root: HTMLElement, n: number, cls: string, colors: string[], dist: [number, number], size: [number, number], dur: [number, number], grav = 0, txt = ''): void {
  for (let i = 0; i < n; i++) {
    const e = document.createElement('i'), a = rnd(0, Math.PI * 2), r = rnd(dist[0], dist[1]);
    e.className = cls; if (txt) e.textContent = txt;
    e.style.cssText = `--x:${Math.cos(a) * r}px;--y:${Math.sin(a) * r + grav}px;--s:${rnd(size[0], size[1])}px;--c:${colors[i % colors.length]};--d:${rnd(dur[0], dur[1])}s;--w:${rnd(0, 0.15)}s`;
    root.appendChild(e);
  }
}
/** Ковка: удары молота со звуком и искрами, пока сервер бросает. Вернёт стоп. */
export function enchFxForge(): () => void {
  css(); enchFxPrep();
  const root = document.createElement('div'); root.className = 'efx-forge'; document.body.appendChild(root);
  let k = 0;
  const hit = (): void => {
    file(HAM[k++ % HAM.length], 0.75, rnd(0.95, 1.08)); haptic('heavy');
    const b = document.createElement('div'); b.className = 'efx'; b.style.zIndex = '1'; root.appendChild(b);
    burst(b, 14, 'efx-p', ['#fff3b0', '#ffb84a', '#ff7a2a'], [50, 140], [3, 6], [0.35, 0.6], 40);
    setTimeout(() => b.remove(), 800);
  };
  hit(); const iv = setInterval(hit, 450);
  return () => { clearInterval(iv); setTimeout(() => root.remove(), 800); };
}
/** Результат: win — золотая вспышка, лучи, волна, искры, звёзды и аккорд; иначе — красная вспышка, трещины, дым, тряска и «срыв». */
export function enchFx(win: boolean, big: string, small = '', shake?: HTMLElement | null): void {
  css();
  const root = document.createElement('div'); root.className = 'efx ' + (win ? 'win' : 'fail');
  root.innerHTML = `<div class="efx-fl"></div>${win ? '<div class="efx-ray"></div>' : ''}<div class="efx-ring"></div>`;
  document.body.appendChild(root);
  if (win) {
    burst(root, 46, 'efx-p', ['#fff8d0', '#ffe27a', '#ffb84a', '#9fe8ff', '#c9f59a'], [120, 320], [4, 10], [0.9, 1.6], 30);
    burst(root, 12, 'efx-st', [''], [90, 220], [16, 28], [1.2, 1.8], -40, '✦');
    setTimeout(() => burst(root, 24, 'efx-p', ['#fff8d0', '#ffd84a'], [60, 200], [3, 6], [0.8, 1.3], 60), 350);
    sndWin(); haptic('success');
  } else {
    root.insertAdjacentHTML('beforeend', '<svg class="efx-cr" viewBox="0 0 200 200"><path d="M100 100 L80 70 L88 52 L70 20"/><path d="M100 100 L130 88 L150 96 L185 80"/><path d="M100 100 L108 132 L96 150 L104 190" style="animation-delay:.05s"/><path d="M100 100 L66 112 L50 104 L14 120" style="animation-delay:.08s"/><path d="M100 100 L124 62 L140 50" style="animation-delay:.1s"/></svg>');
    burst(root, 14, 'efx-sm', [''], [40, 120], [60, 110], [1.2, 1.8], -80);
    burst(root, 26, 'efx-p', ['#ff7a4a', '#e0413a', '#8a2a1a', '#555'], [60, 200], [3, 7], [0.8, 1.4], 160);
    sndFail(); haptic('error');
    const el = shake || document.body;
    el.classList.remove('efx-shk'); void el.offsetWidth; el.classList.add('efx-shk'); setTimeout(() => el.classList.remove('efx-shk'), 600);
  }
  if (big) { const t = document.createElement('div'); t.className = 'efx-tx'; t.textContent = big; if (small) { const s = document.createElement('small'); s.textContent = small; t.appendChild(s); } root.appendChild(t); }
  setTimeout(() => root.remove(), 2300);
}
