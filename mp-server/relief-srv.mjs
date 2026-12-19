// Джарвис 18.10 (рельеф v1): опция сервера RELIEF_SRV=1 (по умолчанию выкл.) — квадрат на слишком крутом месте
// не принимается (перепад запечённых высот под формой > 30 ед.). Защита от изменённого клиента: обычный клиент
// сам не даёт поставить квадрат («Слишком круто для квадрата»). Данные — relief/relief-v1.bin (копия клиентских).
import fs from 'fs';
import zlib from 'zlib';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import * as RC from './relief-core.mjs';

const ON = process.env.RELIEF_SRV === '1';
const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'relief', 'relief-v1.bin');
let hs = null, hd = null, tried = false;
export function reliefLoad() {
  tried = true;
  const u8 = new Uint8Array(fs.readFileSync(FILE));
  const h = RC.parseHeader(u8); if (!h) throw new Error('relief: заголовок');
  const raw = new Uint8Array(zlib.inflateRawSync(u8.subarray(RC.RLF_HEAD, RC.RLF_HEAD + h.clen)));
  const a = RC.decodeResiduals(raw, h.n); if (!a) throw new Error('relief: размер');
  const sha = crypto.createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex');
  if (sha !== h.sha || RC.fnv1a(a) !== h.fnv) throw new Error('relief: сумма');
  hs = a; hd = h;
  return { n: h.n, q: h.q, sha };
}
/** true — «слишком круто для квадрата» (только при RELIEF_SRV=1 и загруженных данных). */
export function reliefSteep(es) {
  if (!ON || !es || !Array.isArray(es.h)) return false;
  if (!tried) { try { reliefLoad(); console.log('[relief] RELIEF_SRV: данные', hd.n, hd.sha.slice(0, 12)); } catch (e) { console.warn('[relief] RELIEF_SRV выкл.:', String(e).slice(0, 160)); } }
  if (!hs) return false;
  const [x, y, z] = es.h.map(Number), l = Math.sqrt(x * x + y * y + z * z); if (!(l > 0)) return false;
  const f = Array.isArray(es.f) && es.f.length === 32 ? es.f.map(Number) : null;
  return RC.spread(hs, hd.n, hd.q, 2400, [x / l, y / l, z / l], f) > 30;
}
export const reliefSrvOn = ON;
