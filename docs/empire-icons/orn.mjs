import '/root/projects/_shared/gemini_flow_shim.mjs'; // 23.12.2026: Flow вместо Gemini, USE_GEMINI=1 вернёт
import fs from 'fs';
const KEY = fs.readFileSync(new URL('../../gemini.key', import.meta.url), 'utf8').trim();
const MODEL = process.env.MODEL || 'gemini-3.1-flash-image';
const GOLD = ' Polished antique gold with fine engraved detail and warm highlights, classical Empire (Napoleonic neoclassical) style. Background: perfectly flat solid pure black (#000000), no gradient, no glow, no texture, no text, no letters, no watermark.';
// Олег 13.10 (14): орнаменты окон «Ампир» — золото на чёрном, чёрный потом уходит в прозрачность (orn-key.py)
const JOBS = {
  divider: ['16:9', 'A single horizontal ornamental divider line for a game UI heading: perfectly left-right symmetric, a small palmette with a tiny laurel wreath in the exact center, thin scrolling acanthus flourishes running left and right and tapering to fine points. One thin strip only, vertically centered, spanning about 90% of the image width, nothing else in the image.' + GOLD],
  corner: ['1:1', 'A single ornamental corner piece for the TOP-LEFT corner of a rectangular frame in a game UI: an acanthus leaf scroll with a small palmette sitting exactly in the top-left corner of the image, and two thin straight double lines running from it, one along the top edge to the right and one along the left edge downwards, both touching the image edges. The rest of the image (center, right, bottom) is empty.' + GOLD],
  wreath: ['1:1', 'A circular laurel wreath frame ring for a round game UI medallion: two laurel branches forming a complete closed circle, tied with a small ribbon at the bottom, the inside of the ring completely empty. Front view, exactly centered, the ring fills about 92% of the image.' + GOLD],
  wood: ['1:1', 'Hand-painted stylized game art of a flat dark walnut wooden board surface seen straight from above, filling the whole image edge to edge: very dark brown, soft fine vertical grain, even lighting, nothing on it.'],
};
async function gen(name, [ar, text], n) {
  const out = `./orn/${name}${n}.png`;
  if (fs.existsSync(out)) return 'skip';
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
        method: 'POST', headers: { 'x-goog-api-key': KEY, 'content-type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text }] }], generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: ar } } }),
      });
      const j = await r.json();
      const p = (j.candidates?.[0]?.content?.parts || []).find((x) => x.inlineData);
      if (p) { fs.writeFileSync(out, Buffer.from(p.inlineData.data, 'base64')); return 'ok'; }
      console.log(name, 'no image', r.status, JSON.stringify(j.error?.message || j).slice(0, 300));
    } catch (e) { console.log(name, 'err', String(e).slice(0, 200)); }
  }
  return 'FAIL';
}
fs.mkdirSync('./orn', { recursive: true });
const only = process.argv.slice(2);
await Promise.all(Object.entries(JOBS).filter(([k]) => !only.length || only.includes(k)).flatMap(([k, v]) => [1, 2].map(async (n) => console.log(k, n, await gen(k, v, n)))));
