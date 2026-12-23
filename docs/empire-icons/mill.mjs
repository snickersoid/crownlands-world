import '/root/projects/_shared/gemini_flow_shim.mjs'; // 23.12.2026: Flow вместо Gemini, USE_GEMINI=1 вернёт
import fs from 'fs';
const KEY = fs.readFileSync(new URL('../../gemini.key', import.meta.url), 'utf8').trim();
const MODEL = process.env.MODEL || 'gemini-3.1-flash-image';
const ref = fs.readFileSync('../../client/public/assets/thumbs/meshy_mill.png').toString('base64');
const BG = ' Background: perfectly flat solid pure magenta (#FF00FF), no gradient, no shadow on the background, no ground, no text. Square image.';
const JOBS = {
  body: 'This is a small render of a windmill building from a stylized fantasy game (wooden tower mill with thatched roof, stone base, stairs). Redraw the same windmill in the same stylized hand-painted 3D game style and colours, larger and crisp, viewed straight from the front, WITHOUT any blades or sails: only the building, with a small round wooden hub (axle cap) visible on the front of the upper part where the blades would attach. The building is centered, fills about 80% of the frame height.' + BG,
  blades: 'This is a small render of a windmill from a stylized fantasy game. Draw ONLY its rotor: four wooden lattice sails (blades) arranged as a perfectly symmetric cross (plus sign shape rotated 45 degrees is NOT wanted: blades point exactly up, right, down, left), joined at a small round wooden hub in the exact center of the image. Flat front-on orthographic view, no perspective, all four blades identical in length and shape, same stylized hand-painted wooden game style with weathered light canvas on the lattice. No building, nothing else. The rotor fills about 90% of the frame and is exactly centered.' + BG,
};
async function gen(name, text, n) {
  const out = `./mill/${name}${n}.png`;
  if (fs.existsSync(out)) return 'skip';
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
        method: 'POST', headers: { 'x-goog-api-key': KEY, 'content-type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ inlineData: { mimeType: 'image/png', data: ref } }, { text }] }], generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '1:1' } } }),
      });
      const j = await r.json();
      const p = (j.candidates?.[0]?.content?.parts || []).find((x) => x.inlineData);
      if (p) { fs.writeFileSync(out, Buffer.from(p.inlineData.data, 'base64')); return 'ok'; }
      console.log(name, 'no image', r.status, JSON.stringify(j.error?.message || j).slice(0, 300));
    } catch (e) { console.log(name, 'err', String(e).slice(0, 200)); }
  }
  return 'FAIL';
}
fs.mkdirSync('./mill', { recursive: true });
const only = process.argv.slice(2);
await Promise.all(Object.entries(JOBS).filter(([k]) => !only.length || only.includes(k)).flatMap(([k, v]) => [1, 2].map(async (n) => console.log(k, n, await gen(k, v, n)))));
