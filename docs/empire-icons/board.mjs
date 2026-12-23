import '/root/projects/_shared/gemini_flow_shim.mjs'; // 23.12.2026: Flow вместо Gemini, USE_GEMINI=1 вернёт
// Олег 20.10: фон доски котировок рынка (чёрная меловая доска в раме «Ампир»)
import fs from "fs";
const KEY = fs.readFileSync(new URL("../../gemini.key", import.meta.url), "utf8").trim();
const MODEL = process.env.MODEL || "gemini-3.1-flash-image";
const P = "Game UI background texture, classical Empire (Napoleonic neoclassical) style. A wide old black slate chalkboard seen straight on, filling the whole image edge to edge, matte charcoal black surface with soft grey smudges of erased white chalk, faint chalk dust near the bottom edge, subtle texture. Thin dark walnut wooden frame with a fine antique gold engraved inlay line around the very edge only. The center must stay empty dark and calm for drawing charts on it. No text, no letters, no numbers, no graphs, no watermark.";
const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, { method: "POST", headers: { "x-goog-api-key": KEY, "content-type": "application/json" },
  body: JSON.stringify({ contents: [{ parts: [{ text: P }] }], generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "3:4" } } }) });
const j = await r.json();
const p = (j.candidates?.[0]?.content?.parts || []).find((x) => x.inlineData);
if (!p) { console.log("no image", r.status, JSON.stringify(j.error?.message || j).slice(0, 300)); process.exit(1); }
fs.writeFileSync("./raw/chalkboard.png", Buffer.from(p.inlineData.data, "base64")); console.log("ok");
