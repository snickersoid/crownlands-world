// CE-DEP3 (Claude 03.11.2026): минимальная сборка тел сообщений TON без библиотек: комментарий и перевод жетона (TEP-74) с forward-комментарием.
// Нужна для пополнения счёта CROWN через TonConnect. Чистые функции, без DOM.

class Bits {
  private a: number[] = [];
  uint(v: bigint | number, n: number): this { const x = BigInt(v); for (let i = n - 1; i >= 0; i--) this.a.push(Number((x >> BigInt(i)) & 1n)); return this; }
  bit(b: 0 | 1): this { this.a.push(b); return this; }
  bytes(u: Uint8Array): this { for (const b of u) this.uint(b, 8); return this; }
  coins(v: bigint): this { if (v < 0n) throw new Error('neg'); if (v === 0n) return this.uint(0, 4); let n = 0; for (let t = v; t > 0n; t >>= 8n) n++; if (n > 15) throw new Error('coins'); return this.uint(n, 4).uint(v, n * 8); }
  addr(raw: { wc: number; hash: Uint8Array }): this { return this.uint(2, 2).bit(0).uint(raw.wc & 0xff, 8).bytes(raw.hash); }
  get length(): number { return this.a.length; }
  toBytes(): Uint8Array {   // с добавлением бита-завершителя, если длина не кратна 8
    const bits = this.a.slice(); const full = bits.length % 8 === 0;
    if (!full) { bits.push(1); while (bits.length % 8) bits.push(0); }
    const out = new Uint8Array(bits.length / 8);
    for (let i = 0; i < bits.length; i++) if (bits[i]) out[i >> 3] |= 0x80 >> (i & 7);
    return out;
  }
}
export interface Cell { bits: Bits; refs: Cell[] }
const cell = (bits: Bits, refs: Cell[] = []): Cell => ({ bits, refs });

/** Сериализация BOC (один корень, без индекса и CRC). Ячейки в порядке «родитель раньше потомка». */
export function bocOf(root: Cell): Uint8Array {
  const order: Cell[] = []; const idx = new Map<Cell, number>();
  const walk = (c: Cell): void => { if (idx.has(c)) return; idx.set(c, order.length); order.push(c); c.refs.forEach(walk); };
  walk(root);
  const body: number[] = [];
  for (const c of order) {
    const nb = c.bits.length, data = c.bits.toBytes();
    body.push(c.refs.length, Math.ceil(nb / 8) + Math.floor(nb / 8));
    for (const b of data) body.push(b);
    for (const r of c.refs) { const i = idx.get(r) as number; if (i > 255) throw new Error('boc'); body.push(i); }
  }
  if (order.length > 255 || body.length > 65535) throw new Error('boc size');
  const hdr = [0xb5, 0xee, 0x9c, 0x72, 0x01, 0x02, order.length, 1, 0, body.length >> 8, body.length & 255, 0];
  return new Uint8Array([...hdr, ...body]);
}
export const b64 = (u: Uint8Array): string => { let s = ''; for (const b of u) s += String.fromCharCode(b); return btoa(s); };

/** Адрес TON: «0:hex» или дружественный (EQ/UQ… base64url). */
export function parseAddr(a: string): { wc: number; hash: Uint8Array } {
  const s = String(a || '').trim();
  const m = s.match(/^(-?\d+):([0-9a-fA-F]{64})$/);
  if (m) { const h = new Uint8Array(32); for (let i = 0; i < 32; i++) h[i] = parseInt(m[2].substr(i * 2, 2), 16); return { wc: Number(m[1]), hash: h }; }
  if (!/^[A-Za-z0-9_-]{48}$/.test(s)) throw new Error('bad_addr');
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/')), u = new Uint8Array(36);
  for (let i = 0; i < 36; i++) u[i] = bin.charCodeAt(i);
  return { wc: u[1] > 127 ? u[1] - 256 : u[1], hash: u.slice(2, 34) };
}
/** Десятичная строка → целое в минимальных единицах (9 знаков), без плавающей точки. null — не число. */
export function toNano(s: string): bigint | null {
  const t = String(s || '').trim().replace(',', '.');
  if (!/^\d+(\.\d{1,9})?$/.test(t)) return null;
  const [i, f = ''] = t.split('.');
  return BigInt(i) * 1000000000n + BigInt((f + '000000000').slice(0, 9));
}
const utf8 = (t: string): Uint8Array => new TextEncoder().encode(t);

/** Текстовый комментарий как тело сообщения: op=0 + текст. */
export function commentPayload(text: string): string {
  return b64(bocOf(cell(new Bits().uint(0, 32).bytes(utf8(text)))));
}
/** Тело transfer кошелька жетона: на dest, с forward-комментарием (уведомление получателю с текстом). */
export function jettonTransferPayload(o: { amount: bigint; dest: string; response: string; comment: string; queryId?: bigint; forwardNano?: bigint }): string {
  const q = o.queryId ?? BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 1000));
  const c = cell(new Bits().uint(0, 32).bytes(utf8(o.comment)));
  const b = new Bits().uint(0x0f8a7ea5, 32).uint(q & 0xffffffffffffffffn, 64).coins(o.amount).addr(parseAddr(o.dest)).addr(parseAddr(o.response)).bit(0).coins(o.forwardNano ?? 1n).bit(1);
  return b64(bocOf(cell(b, [c])));
}
