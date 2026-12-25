import { cors, json } from './http.js';

export function crc16(s) {
  let c = 0xffff;
  for (const b of new TextEncoder().encode(s)) {
    c ^= b << 8;
    for (let i = 0; i < 8; i++) c = (c & 0x8000 ? (c << 1) ^ 0x1021 : c << 1) & 0xffff;
  }
  return c.toString(16).toUpperCase().padStart(4, '0');
}

// QRIS = deretan TLV: 2 digit tag, 2 digit panjang, isi.
export function parse(s) {
  const out = [];
  for (let i = 0; i < s.length;) {
    const tag = s.slice(i, i + 2), len = Number(s.slice(i + 2, i + 4));
    const val = s.slice(i + 4, i + 4 + len);
    if (!/^\d{2}$/.test(tag) || !Number.isInteger(len) || val.length !== len) throw new Error('Format QRIS salah');
    out.push([tag, val]);
    i += 4 + len;
  }
  return out;
}

export function jadiDinamis(statis, amount) {
  statis = statis.trim();
  const tags = parse(statis);
  const crc = tags.at(-1);
  if (!crc || crc[0] !== '63' || crc16(statis.slice(0, -4)) !== crc[1].toUpperCase()) throw new Error('CRC QRIS statis tidak cocok');
  const isi = tags.filter(([t]) => t !== '63' && t !== '54').map(([t, v]) => [t, t === '01' ? '12' : v]);
  const pos = isi.findIndex(([t]) => Number(t) > 54);
  isi.splice(pos < 0 ? isi.length : pos, 0, ['54', String(amount)]);
  const body = isi.map(([t, v]) => t + String(v.length).padStart(2, '0') + v).join('') + '6304';
  return body + crc16(body);
}

export async function handleQris(req, env) {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors(env) });
  if (req.method !== 'POST') return json(env, { error: 'Pakai POST' }, 405);
  if (!env.QRIS_STATIS) return json(env, { error: 'Secret QRIS_STATIS belum diisi' }, 500);
  let amount;
  try { amount = (await req.json()).amount; } catch {}
  if (!Number.isInteger(amount) || amount < 1 || amount > 10_000_000) return json(env, { error: 'amount tidak valid' }, 400);
  try { return json(env, { qris: jadiDinamis(env.QRIS_STATIS, amount) }); }
  catch (e) { return json(env, { error: e.message }, 500); }
}
