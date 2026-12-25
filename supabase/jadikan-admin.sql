-- 1) Buat user dulu di Supabase > Authentication > Users > Add user (centang Auto Confirm).
-- 2) Ganti email di bawah, lalu jalankan.
insert into admins (user_id) select id from auth.users where email = 'GANTI@email.com'
on conflict do nothing;
