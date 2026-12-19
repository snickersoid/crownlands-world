// CRF-FX 20.11 (Дрон: «при удачном крафте вещь падает в сумку; эксклюзив — визуальный эффект и прикольный звук; сломалась — тоже звук и визуалка»).
// Удача — вещь появляется над героем и улетает в сумку (кнопка 🎒 или открытая сумка), сумка подпрыгивает, звон и мягкий «плюх».
// ✨ Эксклюзив — золотая вспышка, вращающиеся лучи, искры, надпись «ЭКСКЛЮЗИВ +N%», фанфара-арпеджио с переливом; потом вещь в сумку.
// Сорвалось — вещь дрожит, краснеет, трескается пополам и осколками падает вниз; треск, хруст и грустный спад тона.
// Звук — синтез Web Audio без файлов, свой AudioContext, уважает surv:sfx / surv:vol (как CombatSnd).

let ac: AudioContext | null = null, out: GainNode | null = null, nb: AudioBuffer | null = null;
function audio(): AudioContext | null {
  let on = true, vol = 0.5;
  try { on = localStorage.getItem('surv:sfx') !== '0'; vol = Math.max(0, Math.min(1, parseFloat(localStorage.getItem('surv:vol') ?? '0.5') || 0.5)); } catch { /* */ }
  if (!on || document.hidden) return null;
  if (!ac) {
    const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    try {
      ac = new C();
      const comp = ac.createDynamicsCompressor(); comp.threshold.value = -12; comp.ratio.value = 5;
      out = ac.createGain(); out.connect(comp); comp.connect(ac.destination);
      const n = Math.floor(ac.sampleRate * 0.8); nb = ac.createBuffer(1, n, ac.sampleRate);
      const d = nb.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    } catch { ac = null; return null; }
  }
  if (ac.state !== 'running') void ac.resume().catch(() => undefined);
  out!.gain.value = vol * 1.3;
  return ac;
}
function tone(f0: number, f1: number, dur: number, type: OscillatorType, gain: number, delay = 0, att = 0.006): void {
  const c = ac!, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + att); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(out!); o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur: number, type: BiquadFilterType, f0: number, f1: number, gain: number, delay = 0, q = 1): void {
  const c = ac!, t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = nb; s.loop = true; f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(out!); s.start(t, Math.random() * 0.3); s.stop(t + dur + 0.05);
}
/** Звук итога крафта. */
export function craftSfx(kind: 'ok' | 'ex' | 'fail'): void {
  if (!audio()) return;
  try {
    if (kind === 'ok') {   // звон готовой вещи и «плюх» в сумку
      tone(1320, 1320, 0.35, 'triangle', 0.22); tone(1980, 1980, 0.25, 'sine', 0.08, 0.01);
      tone(1760, 1760, 0.3, 'triangle', 0.16, 0.09);
      tone(180, 70, 0.22, 'sine', 0.35, 0.62); noise(0.12, 'lowpass', 900, 200, 0.18, 0.62);
    } else if (kind === 'ex') {   // удар-«бум», фанфара вверх, перелив колокольчиков, искристый шум
      tone(110, 55, 0.7, 'sine', 0.45); noise(0.5, 'lowpass', 2500, 200, 0.2);
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => { tone(f, f, 0.5, 'triangle', 0.2, 0.08 + i * 0.09); tone(f * 2, f * 2, 0.3, 'sine', 0.06, 0.08 + i * 0.09); });
      tone(1046.5, 1046.5, 1.4, 'sawtooth', 0.05, 0.55, 0.05); tone(1318.5, 1318.5, 1.4, 'triangle', 0.12, 0.55, 0.05); tone(1567.98, 1567.98, 1.4, 'triangle', 0.1, 0.55, 0.05);
      for (let i = 0; i < 10; i++) { const f = 2400 + Math.random() * 2400; tone(f, f * 1.02, 0.18, 'sine', 0.06, 0.6 + i * 0.07); }
      noise(1.2, 'highpass', 6000, 9000, 0.06, 0.55);
    } else {   // треск, хруст осколков, грустный «вау-вау»
      noise(0.18, 'bandpass', 2600, 500, 0.5, 0, 0.8); noise(0.4, 'lowpass', 1400, 150, 0.35, 0.06);
      tone(140, 50, 0.3, 'sine', 0.35, 0.02);
      for (let i = 0; i < 6; i++) { const f = 1500 + Math.random() * 1800; tone(f, f * 0.9, 0.08, 'triangle', 0.07, 0.2 + i * 0.06 + Math.random() * 0.04); }
      tone(330, 247, 0.35, 'sawtooth', 0.06, 0.55, 0.02); tone(247, 165, 0.6, 'sawtooth', 0.06, 0.9, 0.02);
    }
  } catch { /* */ }
}

const CSS = `
#kfx{position:fixed;inset:0;z-index:10070;pointer-events:none;overflow:hidden}
#kfx .kfx-ic{position:absolute;left:50%;top:40%;width:84px;height:84px;margin:-42px 0 0 -42px;display:flex;align-items:center;justify-content:center;font-size:64px;line-height:1}
#kfx .kfx-ic img{width:100%;height:100%;object-fit:contain}
#kfx .kfx-flash{position:absolute;inset:0;background:radial-gradient(circle at 50% 40%,rgba(255,236,160,.95) 0,rgba(255,196,64,.55) 22%,rgba(120,70,0,.0) 60%)}
#kfx .kfx-rays{position:absolute;left:50%;top:40%;width:150vmax;height:150vmax;margin:-75vmax 0 0 -75vmax;background:repeating-conic-gradient(from 0deg,rgba(255,220,120,.38) 0deg 7deg,rgba(255,220,120,0) 7deg 22deg);-webkit-mask:radial-gradient(circle,#000 0,rgba(0,0,0,.6) 18%,transparent 42%);mask:radial-gradient(circle,#000 0,rgba(0,0,0,.6) 18%,transparent 42%)}
#kfx .kfx-t{position:absolute;left:0;right:0;top:calc(40% + 64px);text-align:center;font:900 30px/1.1 system-ui,sans-serif;letter-spacing:2px;color:#ffe9a8;text-shadow:0 0 12px #ffb000,0 0 28px #ff8a00,0 2px 0 #7a4a00}
#kfx .kfx-t small{display:block;font-size:15px;letter-spacing:.5px;font-weight:800;color:#fff3cf;margin-top:4px}
#kfx .kfx-t.bad{color:#ffb0a0;text-shadow:0 0 10px #ff2a00,0 2px 0 #4a0a00;font-size:24px}
#kfx .kfx-sp{position:absolute;left:50%;top:40%;font-size:18px;color:#ffe08a;text-shadow:0 0 8px #ffb000}
#kfx .kfx-vig{position:absolute;inset:0;box-shadow:inset 0 0 120px 40px rgba(200,20,0,.55)}
`;
let root: HTMLDivElement | null = null;
function layer(): HTMLDivElement {
  if (!root || !root.isConnected) {
    if (!document.getElementById('kfx-css')) { const st = document.createElement('style'); st.id = 'kfx-css'; st.textContent = CSS; document.head.appendChild(st); }
    root = document.createElement('div'); root.id = 'kfx'; document.body.appendChild(root);
  }
  return root;
}
const el = (cls: string, html = ''): HTMLDivElement => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; layer().appendChild(d); return d; };
const kill = (e: HTMLElement, ms: number): void => { setTimeout(() => e.remove(), ms); };
/** Куда летит вещь: открытая сумка, иначе кнопка 🎒. */
function bagAt(): { x: number; y: number; e: HTMLElement | null } {
  const e = (document.querySelector('#kg-inv.open') as HTMLElement | null) || (document.getElementById('kg-inv-btn') as HTMLElement | null);
  const r = e?.getBoundingClientRect();
  return r && r.width ? { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 60), e } : { x: 40, y: innerHeight - 60, e: null };
}
function toBag(ic: HTMLElement, delay: number): void {
  const b = bagAt(), r = ic.getBoundingClientRect(), dx = b.x - (r.left + r.width / 2), dy = b.y - (r.top + r.height / 2);
  ic.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${dx * 0.45}px,${dy * 0.45 - 70}px) scale(.8)`, opacity: 1, offset: 0.45 },
    { transform: `translate(${dx}px,${dy}px) scale(.25)`, opacity: 0.2 }], { duration: 650, delay, easing: 'cubic-bezier(.45,0,.7,1)', fill: 'forwards' });
  if (b.e) b.e.animate([{ transform: b.e.style.transform || 'none' }, { transform: `${b.e.style.transform || ''} scale(1.12)` }, { transform: b.e.style.transform || 'none' }], { duration: 260, delay: delay + 620 });
}
/** Эффект итога крафта: ic — html значка вещи (img или эмодзи), ex — сила эксклюзива %, name — название. */
export function craftFx(kind: 'ok' | 'ex' | 'fail', ic: string, ex = 0, name = ''): void {
  try {
    craftSfx(kind);
    if (kind === 'ok') {
      const i = el('kfx-ic', ic);
      i.animate([{ transform: 'scale(.2)', opacity: 0 }, { transform: 'scale(1.25)', opacity: 1, offset: 0.6 }, { transform: 'scale(1)', opacity: 1 }], { duration: 320, easing: 'ease-out', fill: 'forwards' });
      toBag(i, 420); kill(i, 1150);
      return;
    }
    if (kind === 'ex') {
      const f = el('kfx-flash'), rays = el('kfx-rays'), i = el('kfx-ic', ic), tx = el('kfx-t', `✨ ЭКСКЛЮЗИВ +${ex}% ✨${name ? `<small>${name}</small>` : ''}`);
      f.animate([{ opacity: 0 }, { opacity: 1, offset: 0.08 }, { opacity: 0.55, offset: 0.5 }, { opacity: 0 }], { duration: 2400, fill: 'forwards' });
      rays.animate([{ transform: 'rotate(0deg) scale(.4)', opacity: 0 }, { transform: 'rotate(40deg) scale(1)', opacity: 1, offset: 0.15 }, { transform: 'rotate(160deg) scale(1.1)', opacity: 0 }], { duration: 2500, fill: 'forwards' });
      i.style.filter = 'drop-shadow(0 0 14px #ffd04a) drop-shadow(0 0 30px #ff9d00)';
      i.animate([{ transform: 'scale(.1) rotate(-30deg)', opacity: 0 }, { transform: 'scale(2.3) rotate(8deg)', opacity: 1, offset: 0.35 }, { transform: 'scale(1.9) rotate(0deg)', opacity: 1 }], { duration: 700, easing: 'cubic-bezier(.2,1.6,.4,1)', fill: 'forwards' });
      i.animate([{ transform: 'scale(1.9)' }, { transform: 'scale(2.05)' }, { transform: 'scale(1.9)' }], { duration: 600, delay: 700, iterations: 2 });
      tx.animate([{ transform: 'translateY(20px) scale(.6)', opacity: 0 }, { transform: 'translateY(0) scale(1.1)', opacity: 1, offset: 0.5 }, { transform: 'scale(1)', opacity: 1 }], { duration: 500, delay: 250, fill: 'both' });
      tx.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, delay: 2100, fill: 'forwards' });
      for (let k = 0; k < 22; k++) {
        const s = el('kfx-sp', k % 3 ? '✦' : '★'), a = Math.random() * Math.PI * 2, d = 90 + Math.random() * 180;
        s.style.fontSize = `${12 + Math.random() * 16}px`;
        s.animate([{ transform: 'translate(-50%,-50%) scale(.3)', opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(a) * d}px),calc(-50% + ${Math.sin(a) * d + 40}px)) scale(1) rotate(${Math.random() * 360}deg)`, opacity: 0 }],
          { duration: 1100 + Math.random() * 700, delay: 120 + Math.random() * 500, easing: 'cubic-bezier(.1,.8,.3,1)', fill: 'both' });
        kill(s, 2400);
      }
      setTimeout(() => { i.style.transform = 'scale(1.9)'; toBag(i, 0); }, 1950);
      kill(f, 2500); kill(rays, 2600); kill(tx, 2600); kill(i, 2700);
      return;
    }
    // сорвалось: дрожь, покраснение, трещина пополам, осколки, красная кромка
    const vig = el('kfx-vig'), tx = el('kfx-t bad', `💥 Сломалось${name ? `<small>${name} — материал пропал</small>` : ''}`);
    vig.animate([{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 0 }], { duration: 900, fill: 'forwards' });
    const halves = [0, 1].map((h) => { const e = el('kfx-ic', ic); e.style.clipPath = h ? 'polygon(52% 0,100% 0,100% 100%,40% 100%,58% 60%,44% 35%)' : 'polygon(0 0,52% 0,44% 35%,58% 60%,40% 100%,0 100%)'; return e; });
    halves.forEach((e, h) => {
      e.animate([{ transform: 'translateX(0)', filter: 'none' }, { transform: 'translateX(-6px) rotate(-4deg)', offset: 0.2 }, { transform: 'translateX(6px) rotate(4deg)', offset: 0.4 },
        { transform: 'translateX(-5px)', offset: 0.6 }, { transform: 'translateX(0)', filter: 'sepia(1) saturate(4) hue-rotate(-40deg) brightness(.8)' }], { duration: 420, fill: 'forwards' });
      e.animate([{ transform: 'translate(0,0) rotate(0)', opacity: 1, filter: 'sepia(1) saturate(4) hue-rotate(-40deg) brightness(.8)' },
        { transform: `translate(${h ? 46 : -46}px,${150}px) rotate(${h ? 38 : -38}deg)`, opacity: 0, filter: 'sepia(1) saturate(4) hue-rotate(-40deg) brightness(.5)' }], { duration: 750, delay: 430, easing: 'cubic-bezier(.5,0,1,.6)', fill: 'forwards' });
      kill(e, 1300);
    });
    for (let k = 0; k < 10; k++) {
      const s = el('kfx-sp', '▲'), a = -Math.PI * (0.1 + Math.random() * 0.8), d = 40 + Math.random() * 90;
      s.style.color = '#9a8f86'; s.style.textShadow = 'none'; s.style.fontSize = `${6 + Math.random() * 8}px`;
      s.animate([{ transform: 'translate(-50%,-50%)', opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(a) * d}px),calc(-50% + ${Math.sin(a) * d}px)) rotate(200deg)`, opacity: 1, offset: 0.4 },
        { transform: `translate(calc(-50% + ${Math.cos(a) * d * 1.4}px),calc(-50% + ${160 + Math.random() * 60}px)) rotate(420deg)`, opacity: 0 }], { duration: 900, delay: 420, easing: 'ease-in', fill: 'both' });
      kill(s, 1400);
    }
    tx.animate([{ transform: 'scale(1.4)', opacity: 0 }, { transform: 'scale(1)', opacity: 1, offset: 0.3 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: 1500, delay: 300, fill: 'both' });
    kill(vig, 1000); kill(tx, 1900);
  } catch { /* */ }
}
