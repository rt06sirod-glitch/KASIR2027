import { cors, json } from './http.js';

// Penyimpanan dipilih otomatis: Supabase > Cloudflare KV (binding PAID) > env.STORE (server Node).
function supabase(env) {
  const key = env.SUPABASE_SECRET_KEY;
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`; // service_role lama (JWT)
  const panggil = async (path, init) => {
    const r = await fetch(env.SUPABASE_URL.replace(/\/$/, '') + '/rest/v1/' + path, { ...init, headers });
    if (!r.ok) throw new Error('Supabase ' + r.status + ' ' + await r.text());
    return r.json();
  };
  return {
    catat: (nominal, kunci) => panggil('rpc/catat_bayar', { method: 'POST', body: JSON.stringify({ p_nominal: nominal, p_kunci: kunci }) }),
    async lunas(total, since) {
      const q = `transaksi?select=id&total=eq.${total}&status=eq.lunas&paid_at=gte.${new Date(since - 60000).toISOString()}&limit=1`;
      return (await panggil(q)).length > 0;
    }
  };
}
function kv(store) {
  return {
    async catat(nominal) { await store.put('paid:' + nominal, String(Date.now()), { expirationTtl: 86400 }); return { ok: true }; },
    async lunas(total, since) { return Number(await store.get('paid:' + total)) >= since - 60000; }
  };
}
function pilih(env) {
  if (env.SUPABASE_URL && env.SUPABASE_SECRET_KEY) return supabase(env);
  if (env.PAID) return kv(env.PAID);
  if (env.STORE) return kv(env.STORE);
  return null;
}

// Terima {amount} dan/atau {title, text}. Kalau ada teks notifikasi, harus uang MASUK.
export function ambilNominal({ amount, title = '', text = '' }) {
  const s = `${title} ${text}`.trim();
  if (s && !/terima|nerima|masuk|received/i.test(s)) return null;
  let n = amount;
  if (!Number.isInteger(n)) {
    const m = s.match(/Rp\.?\s*(\d{1,3}(?:\.\d{3})+|\d+)/i);
    n = m ? Number(m[1].replace(/\./g, '')) : 0;
  }
  return n > 0 && n <= 10_000_000 ? n : null;
}

// KasGate: X-Signature = HMAC-SHA256(kunci, body) dalam hex. Pengirim lain boleh pakai X-Secret.
async function sah(req, raw, secret) {
  if (!secret) return false;
  if (req.headers.get('X-Secret') === secret) return true;
  const sig = req.headers.get('X-Signature') || '';
  if (!/^[0-9a-f]{64}$/i.test(sig)) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  return crypto.subtle.verify('HMAC', key, Uint8Array.from(sig.match(/../g), h => parseInt(h, 16)), enc.encode(raw));
}

export async function handleNotif(req, env) {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors(env) });
  const url = new URL(req.url), path = url.pathname.replace(/\/$/, '');
  const store = pilih(env);
  try {
    if (req.method === 'GET' && path.endsWith('/status')) {
      if (!store) return json(env, { error: 'Penyimpanan belum diatur' }, 500);
      const total = Number(url.searchParams.get('total')), since = Number(url.searchParams.get('since'));
      if (!Number.isInteger(total) || total < 1 || !(since > 0)) return json(env, { error: 'parameter salah' }, 400);
      return json(env, { paid: await store.lunas(total, since) });
    }
    if (req.method === 'POST' && path.endsWith('/notif')) {
      const raw = await req.text();
      if (!await sah(req, raw, env.NOTIF_SECRET)) return json(env, { error: 'ditolak' }, 401);
      let body; try { body = JSON.parse(raw); } catch {}
      if (!body || typeof body !== 'object') return json(env, { error: 'body harus JSON' }, 400);
      // Jawab 200 untuk yang tidak dipakai: KasGate menahan antrean selama belum dapat 2xx.
      if (body.test) return json(env, { ok: true, test: true });
      const nominal = ambilNominal(body);
      const basi = typeof body.time === 'number' && Date.now() - body.time > 86_400_000;
      if (!nominal || basi) return json(env, { ok: true, diabaikan: true });
      if (!store) return json(env, { error: 'Penyimpanan belum diatur' }, 500);
      return json(env, await store.catat(nominal, body.id ? String(body.id) : null));
    }
    return json(env, { error: 'tidak ada' }, 404);
  } catch (e) {
    console.error(e);
    return json(env, { error: 'gangguan penyimpanan' }, 502);
  }
}
