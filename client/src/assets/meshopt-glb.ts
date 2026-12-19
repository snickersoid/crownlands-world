// Сжатые модели (glbz, 14.10): GLB мира пережаты с EXT_meshopt_compression + KHR_mesh_quantization.
// PlayCanvas 2.18 сам meshopt не декодирует (нет ни встроенного декодера, ни WasmModule-конфига для него),
// но даёт хук bufferView.processAsync в options container-ассета. Ставим его ОДИН раз на загрузчик
// container-ассетов — так он работает во всех pc.Application (лобби/оружейная и мир) и во всех загрузчиках
// (models.ts, scenery/hex-store, noobGlb, loadFromUrl), без правок в них. Несжатые GLB идут как раньше.
// Декодер (meshoptimizer 1.3, MIT, wasm внутри js ~29 КБ) грузится отдельным чанком при первой сжатой модели.
//
// Кэш: к адресу каждого .glb добавляется ?mz=1 (или &mz=1). Имена файлов не меняются, а nginx отдаёт GLB
// с max-age 7d — метка разводит в кэше браузера старые (несжатые) и новые файлы: новый код не берёт
// устаревшие копии, а при откате старый код не получит из кэша сжатые файлы, которые он не умеет читать.
import * as pc from 'playcanvas';
import { k2UrlOf, k2Load } from './ktx2-glb';   // APL-TEX 27.11: KTX2-копии моделей (<имя>.k2.glb) для Apple

type MeshoptExt = { buffer: number; byteOffset?: number; byteLength: number; byteStride: number; count: number; mode: string; filter?: string };
type GltfBufferView = { extensions?: { EXT_meshopt_compression?: MeshoptExt } };
type ViewCb = (err: unknown, result: Uint8Array | null) => void;
type Decoder = { supported: boolean; ready: Promise<void>; decodeGltfBuffer: (t: Uint8Array, count: number, size: number, src: Uint8Array, mode: string, filter?: string) => void };

/** Поднять при следующем пережатии моделей, чтобы игроки сразу получили новые файлы. */
export const GLB_CACHE_TAG = 'mz=1';

// Олег 29.10: новые здания (Gemini → Meshy, /root/work/newb на 136) пока видны только Олегу и Дрону —
// по тому же адресу модели грузится файл <имя>_v2.glb. Остальные игроки видят прежние модели.
const BLD_V2_IDS = ['<ADMIN_TG_ID>', '446223925'];
export const BLD_V2 = new Set<string>(['house_1', 'house_2', 'townhall_1', 'mine_1', 'meshy_mill', 'sawmill_1', 'sawmill_2', 'house_3', 'house_5b', 'house_5', 'townhall_2', 'townhall_3', 'townhall_4', 'townhall_5', 'townhall_6', 'mill_2', 'mill_3', 'mill_4', 'mill_5', 'mill_6', 'mine_2', 'mine_3', 'mine_4', 'mine_5', 'mine_6', 'sawmill_3', 'sawmill_4', 'sawmill_5', 'sawmill_6', 'shipyard_1', 'shipyard_2', 'shipyard_3', 'shipyard_4', 'shipyard_5', 'fort_1', 'barn_1', 'market_tent', 'boat_1', 'boat_2', 'boat_3', 'boat_4', 'boat_5', 'cit_wall4', 'cit_wall_tower2', 'cit_gatehouse2', 'cit_bastion2', 'cit_tw_archer', 'cit_tw_ballista', 'cit_tw_fire', 'cit_tw_frost']);
let v2on: boolean | null = null;
export function bldV2On(): boolean {
  if (v2on !== null) return v2on;
  const id = String((window as unknown as { Telegram?: { WebApp?: { initDataUnsafe?: { user?: { id?: number } } } } }).Telegram?.WebApp?.initDataUnsafe?.user?.id || '');
  if (!id) return true;   // Олег 20.11: новые здания _v2 — всем (было: только BLD_V2_IDS)   // Telegram ещё не отдал пользователя — спросим позже
  return (v2on = true || BLD_V2_IDS.includes(id));
}
function bldV2Url(u: string): string {
  if (!bldV2On()) return u;
  const m = /assets\/models\/([a-z0-9_]+)\.glb/i.exec(u);
  return m && BLD_V2.has(m[1]!) ? u.replace(m[1] + '.glb', m[1] + '_v2.glb') : u;
}

let decoderP: Promise<Decoder> | null = null;
const getDecoder = (): Promise<Decoder> => (decoderP ??= import('../vendor/meshopt_decoder.mjs').then(async (m) => {
  const d = m.MeshoptDecoder as Decoder;
  if (!d.supported) throw new Error('meshopt: WebAssembly is not supported');
  await d.ready;
  return d;
}));

function decodeView(view: GltfBufferView, buffers: Promise<Uint8Array>[], cb: ViewCb): void {
  const ext = view.extensions?.EXT_meshopt_compression;
  if (!ext) { cb(null, null); return; }   // обычный bufferView — движок прочитает сам
  Promise.all([getDecoder(), buffers[ext.buffer]!]).then(([dec, buf]) => {
    const source = new Uint8Array(buf.buffer, buf.byteOffset + (ext.byteOffset || 0), ext.byteLength);
    const target = new Uint8Array(ext.count * ext.byteStride);
    dec.decodeGltfBuffer(target, ext.count, ext.byteStride, source, ext.mode, ext.filter);
    cb(null, target);
  }).catch((e: unknown) => cb(e, null));
}

type UrlArg = string | { load: string; original: string };
type LoadFn = (url: UrlArg, callback: unknown, asset?: pc.Asset) => void;
try {
  const proto = (pc as unknown as { ContainerHandler?: { prototype: { load: LoadFn; __meshopt?: boolean } } }).ContainerHandler?.prototype;
  if (proto && !proto.__meshopt) {
    const orig = proto.load;
    proto.load = function (this: unknown, url: UrlArg, callback: unknown, asset?: pc.Asset): void {
      let u = typeof url === 'string' ? { load: url, original: url } : url;
      if (u) { const v2 = bldV2Url(u.load); if (v2 !== u.load) u = { load: v2, original: u.original }; }   // Олег 29.10: новые здания только Олегу и Дрону
      if (asset) {
        const o = (asset.options ??= {}) as { bufferView?: { processAsync?: unknown } };
        const bv = (o.bufferView ??= {});
        if (!bv.processAsync) bv.processAsync = decodeView;
      }
      if (u && /\.glb(\?|$)/i.test(u.load) && !/^(blob|data):/i.test(u.load) && !u.load.includes(GLB_CACHE_TAG)) {
        u = { load: u.load + (u.load.includes('?') ? '&' : '?') + GLB_CACHE_TAG, original: u.original };
      }
      // APL-TEX 27.11: есть KTX2-копия и KTX2 включён (Apple) — грузим её; любой сбой → эта же модель обычным GLB.
      const k2 = u ? k2UrlOf(u.load) : null;
      if (u && k2) {
        const uo = u;
        k2Load(k2, (l, cb) => orig.call(this, { load: l, original: uo.original }, cb, asset), uo.load, callback as (err: unknown, res?: unknown) => void);
        return;
      }
      orig.call(this, u, callback, asset);
    };
    proto.__meshopt = true;
  }
} catch (e) { console.warn('[meshopt] hook failed', e); }
