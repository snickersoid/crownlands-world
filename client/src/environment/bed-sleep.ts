// Олег 02.11: сон в кровати — на боку, голова на подушке, под одеялом (горка одеяла поверх тела). Общая поза для лорда,
// Ингрид и Эрика: раньше лежали на спине на уровне матраса и проваливались в кровать, наружу торчала рука.
// Кровать — метка kw-ebed (точка, вверх, к ногам, вбок); матрас ~0.88 м над меткой, подушки ~0.9 м от метки к изголовью.
import * as pc from 'playcanvas';

export type BedPose = { pos: pc.Vec3; up: pc.Vec3; foot: pc.Vec3; right: pc.Vec3 };

const SIDE = 0.42;      // от середины кровати к своему краю
const FOOT = 0.78;      // ступни от метки к изножью: голова (~1.65 м) приходится на подушку
const UP = 1.09;        // ось тела над меткой: матрас + полплеча
const DUVET = 'kw-duvet';

/** Где лежит спящий: side +1 — к bed.right, −1 — к другому краю, 0 — посередине. */
export function bedSpot(b: BedPose, side: number): pc.Vec3 {
  return b.pos.clone().add(b.right.clone().mulScalar(SIDE * side)).add(b.foot.clone().mulScalar(FOOT)).add(b.up.clone().mulScalar(UP));
}

let duvetMat: pc.StandardMaterial | null = null;
function mat(): pc.StandardMaterial {
  if (!duvetMat) {   // как «blanket» в обстановке домов
    duvetMat = new pc.StandardMaterial();
    duvetMat.diffuse = new pc.Color(0.62, 0.13, 0.14); duvetMat.gloss = 0.1; duvetMat.useMetalness = false;
    duvetMat.update();
  }
  return duvetMat;
}

/** Уложить на бок лицом к середине кровати (side как в bedSpot; 0 — как −1) и укрыть одеялом; on=false — встать, одеяло убрать.
 *  root уже повёрнут: Y — вверх, +Z — к ногам (orient(root, up, 0, foot)); model — его ребёнок, ступни в начале координат. */
export function lieOnSide(app: pc.AppBase, root: pc.Entity, model: pc.Entity, side: number, on: boolean): void {
  let d = (root.children.find((c) => c.name === DUVET) as pc.Entity | undefined) ?? null;
  if (!on) { if (d) d.enabled = false; model.setLocalEulerAngles(0, 0, 0); return; }
  const s = side > 0 ? 1 : -1;
  // сначала на спину головой к изголовью (−Z), потом поворот вокруг оси тела: лицо к середине кровати
  const q = new pc.Quat().setFromAxisAngle(pc.Vec3.BACK, 90 * s).mul(new pc.Quat().setFromAxisAngle(pc.Vec3.RIGHT, -90));
  model.setLocalRotation(q);
  if (!d) {
    d = new pc.Entity(DUVET, app);
    const sc = root.getLocalScale(), k = 1 / (sc.x || 1);
    d.setLocalScale(k, k, k);
    const base = new pc.Entity('kw-duvet-b', app);   // от матраса до бока
    base.addComponent('render', { type: 'box', castShadows: false });
    base.render!.meshInstances[0]!.material = mat();
    base.setLocalScale(0.9, 0.3, 1.65); base.setLocalPosition(0, -0.02, -0.55);
    const top = new pc.Entity('kw-duvet-t', app);    // скруглённый верх горкой
    top.addComponent('render', { type: 'cylinder', castShadows: false });
    top.render!.meshInstances[0]!.material = mat();
    top.setLocalEulerAngles(90, 0, 0); top.setLocalScale(0.9, 1.65, 0.4); top.setLocalPosition(0, 0.12, -0.55);
    d.addChild(base); d.addChild(top);
    root.addChild(d);
  }
  d.enabled = true;
}

// Олег 02.11: иногда, когда лорд лёг спать со спутником, балдахин кровати короля задёргивается, на шторах — «Цензура».
const CENSOR: Record<string, string> = {
  ru: 'ЦЕНЗУРА', en: 'CENSORED', es: 'CENSURADO', pt: 'CENSURADO', de: 'ZENSIERT', tr: 'SANSÜRLÜ', id: 'DISENSOR',
  vi: 'KIỂM DUYỆT', zh: '已审查', ja: '検閲済み', ko: '검열됨', hi: 'सेंसर', ar: 'رقابة',
};
function labelMat(app: pc.AppBase, lang: string): pc.StandardMaterial {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0d0b0a'; g.fillRect(0, 0, 512, 128);
  g.strokeStyle = '#d8b25a'; g.lineWidth = 8; g.strokeRect(8, 8, 496, 112);
  const s = CENSOR[lang] || CENSOR.en!;
  let fs = 86; g.font = `900 ${fs}px Georgia, "Noto Sans", system-ui, sans-serif`;
  while (fs > 30 && g.measureText(s).width > 450) { fs -= 4; g.font = `900 ${fs}px Georgia, "Noto Sans", system-ui, sans-serif`; }
  g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, 256, 68);
  const tex = new pc.Texture(app.graphicsDevice, { width: 512, height: 128, mipmaps: true });
  tex.setSource(c);
  const m = new pc.StandardMaterial();
  m.diffuse = new pc.Color(0, 0, 0); m.emissive = new pc.Color(1, 1, 1); m.emissiveMap = tex; m.useLighting = false;
  m.update();
  return m;
}

/** Шторы балдахина кровати короля (в осях метки kw-ebed: столбы ±1.0 × ±1.25, верх 2.6 м над меткой) — сходятся за ~1.4 с,
 *  потом надпись на трёх сторонах. Изголовье у стены — там штор нет. update(dt) каждый кадр, destroy() — проснулся. */
export function censorCurtains(app: pc.AppBase, bed: pc.Entity, curtain: pc.Material, lang: string): { update(dt: number): void; destroy(): void } {
  const grp = new pc.Entity('kw-censor', app);
  bed.addChild(grp);
  const Y = 1.425, H = 2.35, XS = 1.09, ZF = 1.34, ZH = -1.35;
  const piv: { e: pc.Entity; ax: 'x' | 'z' }[] = [];
  const half = (px: number, pz: number, ax: 'x' | 'z', dir: number, len: number): void => {
    const p = new pc.Entity('kw-cens-p', app); p.setLocalPosition(px, Y, pz); grp.addChild(p);
    const b = new pc.Entity('kw-cens-c', app);
    b.addComponent('render', { type: 'box', castShadows: false });
    b.render!.meshInstances[0]!.material = curtain;
    if (ax === 'x') { b.setLocalScale(len + 0.02, H, 0.04); b.setLocalPosition(dir * len / 2, 0, 0); }
    else { b.setLocalScale(0.04, H, len + 0.02); b.setLocalPosition(0, 0, dir * len / 2); }
    p.addChild(b); piv.push({ e: p, ax });
  };
  half(-XS, ZF, 'x', 1, XS); half(XS, ZF, 'x', -1, XS);                 // в изножье — две половины к середине
  for (const sx of [-1, 1]) { half(sx * XS, ZH, 'z', 1, (ZF - ZH) / 2); half(sx * XS, ZF, 'z', -1, (ZF - ZH) / 2); }   // по бокам
  const lm = labelMat(app, lang), labels: pc.Entity[] = [];
  // Олег 02.11 (2): надпись — для того, кто смотрит со стороны (камера на это время отлетает от кровати), только снаружи
  for (const [x, z, yaw, w] of [[0, ZF + 0.035, 0, 1.7], [XS + 0.035, 0, 90, 1.9], [-XS - 0.035, 0, -90, 1.9]] as const) {
    const a = new pc.Entity('kw-cens-l', app); a.setLocalPosition(x, 1.65, z); a.setLocalEulerAngles(0, yaw, 0); grp.addChild(a);
    const pl = new pc.Entity('kw-cens-lp', app);
    pl.addComponent('render', { type: 'plane', castShadows: false });
    pl.render!.meshInstances[0]!.material = lm;
    pl.setLocalEulerAngles(90, 0, 0); pl.setLocalScale(w, 1, w / 4);
    a.addChild(pl); a.enabled = false; labels.push(a);
  }
  let t = 0;
  const set = (k: number): void => { for (const p of piv) p.e.setLocalScale(p.ax === 'x' ? k : 1, 1, p.ax === 'z' ? k : 1); };
  set(0.06);
  return {
    update(dt: number): void {
      if (t > 1.6) return;
      t += dt;
      const k = Math.min(1, t / 1.4);
      set(0.06 + 0.94 * (1 - (1 - k) * (1 - k)));
      if (t > 1.4) for (const l of labels) l.enabled = true;
    },
    destroy(): void { try { grp.destroy(); } catch { /* уже снесён вместе с домом */ } (lm.emissiveMap as pc.Texture | null)?.destroy(); lm.destroy(); },
  };
}
