// Джарвис 19.10 (рельеф v1): типы общего ядра relief-core.js (сам код — байт в байт как mp-server/relief-core.mjs).
export type V3 = [number, number, number] | number[];
export interface RlfHeader { ver: number; n: number; q: number; flags: number; count: number; fnv: number; clen: number; sha: string }
export interface RlfTerrace { c: V3; f?: number[] | null; r0: number; add: number; core?: number; w: number; hT: number }
/** Джарвис 20.10 (fix1): запись узла террас — [приоритет, край, hT, K, Σk⁴, Σk⁴·hT]. */
export type RlfTouched = Map<number, number[]>;
export const RLF_MAGIC: number;
export const RLF_HEAD: number;
export const K1: number;
export const K3: number;
export function pf(a: number): number;
export function pinv(s: number): number;
export const FACES: number[][][];
export const COS32: number[];
export const SIN32: number[];
export function parseHeader(u8: Uint8Array): RlfHeader | null;
export function decodeResiduals(raw: Uint8Array, n: number): Int16Array | null;
export function encodeResiduals(hs: Int16Array, n: number): Uint8Array;
export function fnv1a(hs: Int16Array): number;
export function faceCoords(x: number, y: number, z: number, n: number, out: number[]): number[];
export function sampleH(hs: Int16Array, n: number, q: number, x: number, y: number, z: number): number;
export function nodeDir(f: number, i: number, j: number, PA: Float64Array, out: number[]): number[];
export function pinvTable(n: number): Float64Array;
export function basis(cx: number, cy: number, cz: number): number[];
export function rayPoint(c: V3, B: number[], k: number, r: number, R: number, out: number[]): number[];
export function spread(hs: Int16Array, n: number, q: number, R: number, c: V3, f: number[] | null | undefined): number;
export function sstep(a: number, b: number, x: number): number;
export function faceProj(f: number, x: number, y: number, z: number, n: number, out: number[]): boolean;
export function circleBoxes(c: V3, reach: number, n: number, R: number): number[][];
export function shapeR(f: number[], B: number[], c: V3, d: V3): number;
export function applyTerraces(base: Int16Array, out: Int16Array, n: number, q: number, R: number, T: RlfTerrace[], PA: Float64Array, pad: number): number;
/** Джарвис 19.10: высота (×q, целое) на сетке half-float атласа R16F. */
export function snapHalf(v: number): number;
/** Джарвис 20.10 (fix1, С2): террасы по частям — охват, вклад одной террасы, запись, отметка кругов, пересчёт только кругов. */
export function terraceReach(t: RlfTerrace, pad: number): number;
export function terraceTouch(t: RlfTerrace, n: number, R: number, PA: Float64Array, pad: number, touched: RlfTouched, mark: Uint8Array | null): void;
export function terraceCommit(base: Int16Array, out: Int16Array, q: number, touched: RlfTouched, list: number[] | null): number;
export function terraceMark(n: number, R: number, PA: Float64Array, circles: number[][], mark: Uint8Array, list: number[]): number[];
export function terraceHits(t: RlfTerrace, pad: number, R: number, circles: number[][]): boolean;
export function applyTerracesDirty(base: Int16Array, out: Int16Array, n: number, q: number, R: number, T: RlfTerrace[], PA: Float64Array, pad: number, circles: number[][], mark: Uint8Array): number;
