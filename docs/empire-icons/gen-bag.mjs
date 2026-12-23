import '/root/projects/_shared/gemini_flow_shim.mjs'; // 23.12.2026: Flow вместо Gemini, USE_GEMINI=1 вернёт
import fs from 'fs';
const KEY = fs.readFileSync(new URL('../../gemini.key', import.meta.url), 'utf8').trim();
const MODEL = process.env.MODEL || 'gemini-3.1-flash-image';
const ref = fs.readFileSync('./raw/bag-ref.jpg').toString('base64');
const prompt = 'Game UI panel background for an inventory window, in the same style as the reference image: an open leather satchel / bag seen from the front. Thick dark black-grey worn leather border with ornate antique gold baroque corner ornaments at top-left, top-right, bottom-left and bottom-right, a twisted gold rope stitching running around the inner edge. The inner area is a large flat smooth warm brown suede leather field, empty, evenly lit, filling about 80% of the image, with nothing on it. At the bottom center there is a closed leather flap with a round dark medallion button showing the two Latin letters "CL" engraved in silver, clearly readable. Classical Empire game style, polished, high detail. Portrait orientation. No other text, no watermark, no items inside.';
for (let i = 0; i < 3; i++) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: 'POST', headers: { 'x-goog-api-key': KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts: [{ inlineData: { mimeType: 'image/jpeg', data: ref } }, { text: prompt }] }], generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '3:4' } } }),
  });
  const j = await r.json();
  const p = (j.candidates?.[0]?.content?.parts || []).find((x) => x.inlineData);
  if (p) { fs.writeFileSync(`./raw/bag-panel${process.argv[2]||''}.png`, Buffer.from(p.inlineData.data, 'base64')); console.log('ok'); break; }
  console.log('no image', r.status, JSON.stringify(j.error?.message || j.candidates?.[0]?.finishReason || j).slice(0, 300));
}
