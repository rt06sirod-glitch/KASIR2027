-- Opsional. Jalankan sekali. Data warga dimasukkan lewat halaman admin.
insert into peraturan (urut, isi) values
 (1,'Iuran dibayar paling lambat tanggal 10 setiap bulan.'),
 (2,'Simpan bukti pembayaran.'),
 (3,'Laporkan gangguan air kepada pengurus.')
on conflict do nothing;
