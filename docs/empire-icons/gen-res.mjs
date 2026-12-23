import '/root/projects/_shared/gemini_flow_shim.mjs'; // 23.12.2026: Flow вместо Gemini, USE_GEMINI=1 вернёт
import fs from 'fs';
const KEY = fs.readFileSync(new URL('../../gemini.key', import.meta.url), 'utf8').trim();
const MODEL = process.env.MODEL || 'gemini-3.1-flash-image';
const STYLE = 'Game UI icon, classical Empire (Napoleonic neoclassical) style. A single object painted in its own natural realistic colors (NOT gold, NOT golden, NOT monochrome), richly shaded like an enamel painting, with only a very thin antique gold outline. The object must be instantly recognizable by color and silhouette. Centered and large, filling about 75% of the frame. Background: full-bleed flat dark walnut wood, very dark brown, subtle grain, no frame, no border, no circle, no text, no letters, no watermark. Square image, simple bold readable silhouette that stays clear at 32 pixels. Subject: ';
export async function gen(name, subject) {
  const out = `./raw-res/${name}.png`;
  if (fs.existsSync(out)) return 'skip';
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
        method: 'POST', headers: { 'x-goog-api-key': KEY, 'content-type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: STYLE + subject }] }], generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '1:1' } } }),
      });
      const j = await r.json();
      const p = (j.candidates?.[0]?.content?.parts || []).find((x) => x.inlineData);
      if (p) { fs.writeFileSync(out, Buffer.from(p.inlineData.data, 'base64')); return 'ok'; }
      console.log(name, 'no image', r.status, JSON.stringify(j.error?.message || j.candidates?.[0]?.finishReason || j).slice(0, 300));
    } catch (e) { console.log(name, 'err', String(e).slice(0, 200)); }
  }
  return 'FAIL';
}
const LIST = JSON.parse(fs.readFileSync('./list-res.json', 'utf8'));
const only = process.argv.slice(2);
fs.mkdirSync('./raw-res', { recursive: true });
const jobs = Object.entries(LIST).filter(([k]) => !only.length || only.includes(k));
let i = 0;
await Promise.all(Array.from({ length: 4 }, async () => { while (i < jobs.length) { const [k, v] = jobs[i++]; console.log(k, await gen(k, v)); } }));
