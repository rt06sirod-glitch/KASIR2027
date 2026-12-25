# Pengirim notifikasi di HP admin

APK khusus belum dibuat. Bisa memakai aplikasi otomatisasi seperti **MacroDroid**.

## Kontrak
    POST {NOTIF_URL}/notif
    Header: X-Secret: <NOTIF_SECRET>
            Content-Type: application/json
    Body (salah satu):
      {"amount": 25123, "id": "unik-per-notifikasi"}
      {"title": "...", "text": "...isi notifikasi...", "id": "unik-per-notifikasi"}

`id` opsional, dipakai Supabase agar notifikasi ganda tidak dihitung dua kali.
Teks hanya diterima jika mengandung "terima", "masuk", atau "received" dan nominal `Rp`.

## MacroDroid
1. Trigger: Notification Received > aplikasi DANA (merchant).
2. Action: HTTP Request > POST, URL, header, dan body seperti di atas. Isi judul/teks notifikasi lewat tombol magic text; untuk `id` pakai magic text waktu.
3. Beri izin akses notifikasi dan matikan penghemat baterai untuk MacroDroid.
4. Uji dengan pembayaran kecil. Jika gagal (422), cocokkan kata di notifikasi asli dengan aturan di `workers/shared/notif.js`.

Judul/teks yang berisi tanda kutip atau baris baru bisa merusak JSON; uji dengan notifikasi asli.
Siapa pun yang memegang NOTIF_SECRET bisa memalsukan pembayaran, jadi rahasiakan dan cocokkan mutasi secara berkala.
