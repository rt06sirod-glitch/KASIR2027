const rp = n => 'Rp ' + Number(n).toLocaleString('id-ID');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tgl = s => new Date(s).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });

// ===== DATA DUMMY (nama fiktif). Dipakai selama Supabase belum diisi di config.js. =====
const NAMA = ['Ulum','Wulan','Budi Santoso','Siti Aminah','Agus Setiawan','Dewi Lestari','Rudi Hartono','Nur Hidayah','Joko Susilo','Rina Marlina',
  'Ahmad Fauzi','Sri Wahyuni','Hendra Wijaya','Fitri Handayani','Bambang Irawan','Yuni Astuti','Dedi Kurniawan','Lina Kartika','Eko Prasetyo','Maya Sari',
  'Slamet Riyadi','Ani Suryani','Fajar Nugroho','Ratna Dewi','Wahyu Hidayat','Indah Permata','Imam Syafii','Tutik Rahayu','Arif Rahman','Nina Oktaviani',
  'Teguh Saputra','Ika Puspita','Yusuf Maulana','Diana Putri','Heri Gunawan','Lilis Setyowati','Andi Firmansyah','Sari Utami','Doni Pratama','Wati Ningsih'];

function dataAwal() {
  const db = {
    warga: NAMA.map((nama, n) => ({ id: n, nama, no_rumah: 'ABCD'[Math.floor(n / 10)] + (n % 10 + 1), hp: '',
      status: n % 9 === 8 ? 'singgah' : n % 4 === 3 ? 'kontrak' : 'tetap' })),
    items: [
      { id: 'kn', tanggal: '2026-11-01', nama: 'Kas November 2026', harga: 25000, warga: '', aktif: true },
      { id: 'kd', tanggal: '2026-12-01', nama: 'Kas Desember 2026', harga: 25000, warga: '', aktif: true },
      { id: 'ad', tanggal: '2026-12-01', nama: 'Air Desember 2026', harga: 40000, warga: '', aktif: true },
      { id: 'kj', tanggal: '2027-01-01', nama: 'Kas Januari 2027', harga: 25000, warga: '', aktif: true }
    ],
    transaksi: [],
    peraturan: ['Iuran dibayar paling lambat tanggal 10 setiap bulan.', 'Simpan bukti pembayaran.', 'Laporkan gangguan air kepada pengurus.']
  };
  db.warga.forEach((w, n) => {
    const lunas = n % 4 === 1 ? 4 : n % 3 === 0 ? 2 : 1;
    const items = db.items.slice(0, lunas).map(({ id, nama, harga }) => ({ id, nama, harga }));
    const subtotal = items.reduce((a, i) => a + i.harga, 0);
    const waktu = `2026-12-${String(1 + n % 20).padStart(2, '0')}T10:00:00+07:00`;
    db.transaksi.push({ id: 'trx' + String(n + 1).padStart(5, '0'), warga: w.id, items, subtotal, kode_unik: n + 101, total: subtotal + n + 101, created_at: waktu, paid_at: waktu });
  });
  return db;
}

const KUNCI = 'kasir-rt06-db';
const PAKAI_SUPABASE = !!(CONFIG.SUPABASE_URL && CONFIG.SUPABASE_KEY);
const HALAMAN_ADMIN = !!document.getElementById('fAtur');
let DB, WARGA = [];

const hariIni = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
// riwayat_status: [{ sampai, status }] = status lama yang berlaku untuk tagihan bertanggal SEBELUM "sampai".
function statusPada(w, tanggal = '') {
  const lama = [...(w.riwayat_status || [])].sort((a, b) => a.sampai.localeCompare(b.sampai)).find(r => tanggal < r.sampai);
  return lama ? lama.status : w.status;
}
function hargaUntuk(item, w) {
  const s = statusPada(w, item.tanggal);
  return (s === 'kontrak' && item.harga_kontrak) || (s === 'singgah' && item.harga_singgah) || item.harga;
}
function hitung(w) {
  w.riwayat = DB.transaksi.filter(t => t.warga === w.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const sudah = new Set(w.riwayat.flatMap(t => t.items.map(i => i.id)));
  w.items = DB.items.filter(i => i.aktif && (i.warga === '' || i.warga === w.id) && !sudah.has(i.id))
    .map(i => ({ ...i, harga: hargaUntuk(i, w) }));
}
function susun() {
  WARGA = DB.warga.map(w => ({ ...w }));
  WARGA.forEach(hitung);
}
function muatData() {
  if (PAKAI_SUPABASE) return;
  try { DB = JSON.parse(localStorage.getItem(KUNCI)) || DB || dataAwal(); } catch { DB = DB || dataAwal(); }
  susun();
}
function simpan() {
  try { localStorage.setItem(KUNCI, JSON.stringify(DB)); } catch {}
  muatData();
}
function simpanBayar(w, order) {
  muatData();
  DB.transaksi.push({ ...order, warga: w.id, items: order.items.map(({ id, nama, harga }) => ({ id, nama, harga })) });
  simpan();
  hitung(w);
}

// ===== Supabase (REST langsung, tanpa library) =====
const SESI = 'kasir-rt06-token';
const token = () => { try { return HALAMAN_ADMIN ? sessionStorage.getItem(SESI) : null; } catch { return null; } };
async function sb(path, { method = 'GET', body, headers = {} } = {}) {
  const h = { apikey: CONFIG.SUPABASE_KEY, 'Content-Type': 'application/json', ...headers };
  const t = token();
  if (t) h.Authorization = 'Bearer ' + t;
  else if (CONFIG.SUPABASE_KEY.startsWith('eyJ')) h.Authorization = 'Bearer ' + CONFIG.SUPABASE_KEY;
  const r = await fetch(CONFIG.SUPABASE_URL + path, { method, headers: h, body: body && JSON.stringify(body), cache: 'no-store' });
  const teks = await r.text();
  const hasil = teks ? JSON.parse(teks) : null;
  if (!r.ok) throw Object.assign(new Error(hasil?.message || hasil?.msg || hasil?.error_description || 'Gagal (' + r.status + ')'), { status: r.status });
  return hasil;
}
const rest = (path, opsi) => sb('/rest/v1/' + path, opsi);
const rpc = (nama, body) => rest('rpc/' + nama, { method: 'POST', body });
// Supabase membatasi 1000 baris per permintaan, jadi diambil bertahap.
async function semua(path) {
  const out = [];
  for (let dari = 0; ; dari += 1000) {
    const x = await rest(`${path}&limit=1000&offset=${dari}`);
    out.push(...x);
    if (x.length < 1000) return out;
  }
}
async function segarkan() {
  if (!PAKAI_SUPABASE) return muatData();
  const [warga, items, transaksi, aturan] = await Promise.all([
    semua((HALAMAN_ADMIN ? 'warga' : 'warga_publik') + '?select=*&order=id'),
    semua('items?select=*&order=dibuat,id'),
    semua(HALAMAN_ADMIN ? 'transaksi?select=*&status=eq.lunas&order=created_at,id' : 'transaksi_publik?select=*&order=created_at,id'),
    semua('peraturan?select=isi&order=urut')
  ]);
  DB = { warga: warga.map(w => ({ hp: '', ...w })), items: items.map(i => ({ ...i, warga: i.warga ?? '' })), transaksi, peraturan: aturan.map(p => p.isi) };
  susun();
}

// ===== Perubahan data oleh admin =====
const idBaru = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const lokal = fn => { muatData(); fn(); simpan(); };
const AKSI_LOKAL = {
  tambahItem: item => lokal(() => DB.items.push({ id: idBaru(), aktif: true, ...item })),
  tambahWarga: baru => lokal(() => { let id = Math.max(-1, ...DB.warga.map(w => w.id)); baru.forEach(w => DB.warga.push({ id: ++id, ...w })); }),
  ubahStatus: (id, status) => lokal(() => {
    const w = DB.warga.find(x => x.id === id), sampai = hariIni();
    if (w.status === status) return;
    w.riwayat_status = w.riwayat_status || [];
    if (!w.riwayat_status.some(r => r.sampai === sampai)) w.riwayat_status.push({ sampai, status: w.status });
    w.status = status;
  }),
  ubahHarga: (id, kolom, harga) => lokal(() => DB.items.find(i => i.id === id)[kolom] = harga),
  aktifItem: (id, aktif) => lokal(() => DB.items.find(i => i.id === id).aktif = aktif),
  hapusItem: id => lokal(() => DB.items = DB.items.filter(i => i.id !== id)),
  hapusWarga: id => lokal(() => { DB.warga = DB.warga.filter(w => w.id !== id); DB.items = DB.items.filter(i => i.warga !== id); }),
  peraturan: baris => lokal(() => DB.peraturan = baris),
  lunas: (w, i) => { const t = new Date().toISOString(); simpanBayar(w, { id: idBaru(), items: [i], subtotal: i.harga, kode_unik: 0, total: i.harga, created_at: t, paid_at: t }); },
  reset: () => { try { localStorage.removeItem(KUNCI); } catch {} DB = null; muatData(); }
};
const ke = id => '?id=eq.' + encodeURIComponent(id);
const AKSI_SUPABASE = {
  tambahItem: item => rest('items', { method: 'POST', body: { ...item, warga: item.warga === '' ? null : item.warga } }),
  tambahWarga: baru => rest('warga', { method: 'POST', body: baru }),
  ubahStatus: (id, status) => rest('warga' + ke(id), { method: 'PATCH', body: { status } }),
  ubahHarga: (id, kolom, harga) => rest('items' + ke(id), { method: 'PATCH', body: { [kolom]: harga } }),
  aktifItem: (id, aktif) => rest('items' + ke(id), { method: 'PATCH', body: { aktif } }),
  hapusItem: id => rest('items' + ke(id), { method: 'DELETE' }),
  async hapusWarga(id) {
    await rest('transaksi?status=neq.lunas&warga=eq.' + id, { method: 'DELETE' });
    await rest('warga' + ke(id), { method: 'DELETE' });
  },
  peraturan: baris => rpc('simpan_peraturan', { p_baris: baris }),
  lunas: (w, i) => rest('transaksi', { method: 'POST', body: { warga: w.id, items: [{ id: i.id, nama: i.nama, harga: i.harga }], subtotal: i.harga, total: i.harga, status: 'lunas', paid_at: new Date().toISOString() } })
};
const AKSI = PAKAI_SUPABASE ? AKSI_SUPABASE : AKSI_LOKAL;

if (PAKAI_SUPABASE) { const d = document.querySelector('.demo'); if (d) d.hidden = true; }
muatData();
if (!DB) { DB = { warga: [], items: [], transaksi: [], peraturan: [] }; }
