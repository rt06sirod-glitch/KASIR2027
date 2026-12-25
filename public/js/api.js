// Satu-satunya tempat halaman berbicara dengan server.
const API = {
  simulasi: !(CONFIG.QRIS_URL && CONFIG.NOTIF_URL),

  async buatQris(amount) {
    if (this.simulasi) return null;
    const r = await fetch(CONFIG.QRIS_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ amount }) });
    if (!r.ok) throw new Error('QRIS gagal');
    return (await r.json()).qris;
  },

  async cekBayar(total, sejak) {
    const r = await fetch(`${CONFIG.NOTIF_URL}/status?total=${total}&since=${sejak}`, { cache: 'no-store' });
    return r.ok && (await r.json()).paid === true;
  }
};
