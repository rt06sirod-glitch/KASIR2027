# GitHub sebagai repo, Cloudflare yang deploy

## 1. GitHub
Buat repository (boleh Private). Unggah **seluruh isi** folder ini ke branch `main`.
`wrangler.toml` harus berada di paling atas repo.
Di HP yang tidak bisa mengunggah folder: Add file > Create new file, ketik path lengkap (mis. `public/js/data.js`), tempel isinya.

## 2. Cloudflare
1. Workers & Pages > Create application > Import a repository > Get started.
2. Pilih akun GitHub dan repo tadi.
3. Project name: `kasir-rt06`. Deploy command biarkan `npx wrangler deploy`.
4. Save and Deploy. Alamat web: `https://kasir-rt06.NAMA.workers.dev`.

## 3. Secret
Worker `kasir-rt06` > Settings > Variables and Secrets (pilih tipe **Secret**):
- `QRIS_STATIS`: teks QRIS merchant, diawali `000201`
- `NOTIF_SECRET`: teks acak minimal 32 karakter

Aplikasi HP mengirim ke `https://kasir-rt06.NAMA.workers.dev/notif` (format di `docs/APK.md`).

Selanjutnya setiap commit ke `main` otomatis di-deploy. Tidak perlu mengedit alamat di `config.js`.

## Supabase (nanti)
1. SQL Editor: `supabase/schema.sql`, lalu `supabase/data-awal.sql` (opsional).
2. Authentication: matikan pendaftaran publik, Add user (Auto Confirm).
3. Ganti email di `supabase/jadikan-admin.sql`, jalankan.
4. Cloudflare: tambah Secret `SUPABASE_URL` dan `SUPABASE_SECRET_KEY`.
5. GitHub: isi `SUPABASE_URL` dan `SUPABASE_KEY` (publishable) di `public/js/config.js`.
