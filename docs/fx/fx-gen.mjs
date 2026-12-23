import '/root/projects/_shared/gemini_flow_shim.mjs'; // 23.12.2026: Flow вместо Gemini, USE_GEMINI=1 вернёт
import fs from 'fs';
const KEY = fs.readFileSync('/root/projects/crownlands-world/gemini.key', 'utf8').trim();
const MODEL = process.env.MODEL || 'gemini-3.1-flash-image';
const BASE = 'Game visual effect sprite for a dark fantasy 3D game, painterly realistic style, glowing, high detail. Isolated on a PURE SOLID BLACK background (#000000), nothing else in frame, no text, no watermark, no frame, no shadow on background, centered, square image. Subject: ';
const LIST = {
  acid_glob: 'a single flying blob of toxic glowing acid spit, vivid poison-green and yellow-lime liquid, translucent viscous goo with bright inner glow, bubbles inside, small droplets and wobbly tendrils trailing behind, wet glossy highlights, faint green steam. The blob fills about 60% of the frame.',
  acid_splash: 'top-down view of a splattered puddle of glowing toxic acid on the ground, irregular splash shape with many droplets around the edges, vivid poison-green and lime liquid, bubbling and fizzing, bright glowing core, thin green vapor wisps. Fills about 85% of the frame.',
};
fs.mkdirSync('/root/projects/crownlands-world/docs/fx/raw', { recursive: true });
for (const [name, subj] of Object.entries(LIST)) {
  const out = `/root/projects/crownlands-world/docs/fx/raw/${name}.png`;
  if (fs.existsSync(out)) { console.log(name, 'skip'); continue; }
  let ok = false;
  for (let i = 0; i < 3 && !ok; i++) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
        method: 'POST', headers: { 'x-goog-api-key': KEY, 'content-type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: BASE + subj }] }], generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '1:1' } } }),
      });
      const j = await r.json();
      const p = (j.candidates?.[0]?.content?.parts || []).find((x) => x.inlineData);
      if (p) { fs.writeFileSync(out, Buffer.from(p.inlineData.data, 'base64')); ok = true; console.log(name, 'ok'); }
      else console.log(name, 'no image', r.status, JSON.stringify(j.error?.message || j.candidates?.[0]?.finishReason || '').slice(0, 300));
    } catch (e) { console.log(name, 'err', String(e).slice(0, 200)); }
  }
}
