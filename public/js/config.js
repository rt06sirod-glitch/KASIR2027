// Kosong = mode contoh. Isi setelah server siap (tanpa / di akhir).
// File ini bisa dibaca semua orang: JANGAN taruh secret / service_role key.
const CONFIG = {
  QRIS_URL: '/qris',             // Worker yang sama dengan web
  NOTIF_URL: location.origin,
  SUPABASE_URL: '',   // mis. https://abcd.supabase.co
  SUPABASE_KEY: ''    // publishable key (sb_publishable_...)
};
