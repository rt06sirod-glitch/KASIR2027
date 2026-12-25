-- KASIR RT06 - jalankan seluruh file ini di Supabase > SQL Editor. Aman diulang.
create table if not exists warga (
  id bigint generated always as identity primary key,
  nama text not null, no_rumah text not null, hp text not null default '',
  status text not null default 'tetap' check (status in ('tetap','kontrak','singgah')),
  unique (nama, no_rumah)
);
create table if not exists items (
  id text primary key default gen_random_uuid()::text,
  nama text not null, harga int not null check (harga > 0),
  warga bigint references warga(id) on delete cascade,  -- null = semua warga
  aktif boolean not null default true,
  dibuat timestamptz not null default now()
);
-- harga = harga warga tetap; kolom kosong berarti sama dengan harga tetap
alter table items add column if not exists harga_kontrak int check (harga_kontrak > 0);
alter table items add column if not exists harga_singgah int check (harga_singgah > 0);
alter table items add column if not exists tanggal date not null default ((now() at time zone 'Asia/Jakarta')::date);
alter table warga add column if not exists riwayat_status jsonb not null default '[]';

-- Ganti status: status lama dicatat, tagihan bertanggal sebelum hari ini tidak berubah.
create or replace function catat_status() returns trigger language plpgsql set search_path = public as $$
declare v_hari text := to_char(now() at time zone 'Asia/Jakarta', 'YYYY-MM-DD');
begin
  if not exists (select 1 from jsonb_array_elements(old.riwayat_status) r where r->>'sampai' = v_hari) then
    new.riwayat_status := old.riwayat_status || jsonb_build_object('sampai', v_hari, 'status', old.status);
  end if;
  return new;
end $$;
drop trigger if exists warga_status on warga;
create trigger warga_status before update of status on warga
  for each row when (old.status is distinct from new.status) execute function catat_status();

create or replace function harga_untuk(p_item items, p_warga warga) returns int language sql stable set search_path = public as $$
  select coalesce(case s.status when 'kontrak' then p_item.harga_kontrak when 'singgah' then p_item.harga_singgah end, p_item.harga)
  from (select coalesce((select r->>'status' from jsonb_array_elements(p_warga.riwayat_status) r
                          where to_char(p_item.tanggal, 'YYYY-MM-DD') < r->>'sampai' order by r->>'sampai' limit 1),
                        p_warga.status) as status) s
$$;

create table if not exists transaksi (
  id text primary key default substr(replace(gen_random_uuid()::text,'-',''),1,16),
  warga bigint not null references warga(id),
  items jsonb not null, subtotal int not null, kode_unik int not null default 0, total int not null,
  status text not null default 'menunggu' check (status in ('menunggu','lunas','batal')),
  created_at timestamptz not null default now(), paid_at timestamptz
);
-- dua pesanan yang sedang menunggu tidak boleh punya total sama
create unique index if not exists transaksi_total_menunggu on transaksi(total) where status = 'menunggu';
create table if not exists peraturan (urut int primary key, isi text not null);
create table if not exists admins (user_id uuid primary key references auth.users(id) on delete cascade);
create table if not exists notifikasi (
  id bigint generated always as identity primary key,
  kunci text unique, nominal int not null, cocok text references transaksi(id) on delete set null,
  diterima timestamptz not null default now()
);

create or replace function is_admin() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from admins where user_id = auth.uid()) $$;

-- Warga membuat pesanan. Nominal dihitung DI SERVER, bukan dari browser.
create or replace function buat_pesanan(p_warga bigint, p_items text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_items jsonb; v_sub int; v_kode int; v_row transaksi;
begin
  if not exists (select 1 from warga where id = p_warga) then raise exception 'Warga tidak ditemukan'; end if;
  select jsonb_agg(jsonb_build_object('id', i.id, 'nama', i.nama, 'harga', harga_untuk(i, w)) order by i.dibuat), sum(harga_untuk(i, w))
    into v_items, v_sub
    from items i join warga w on w.id = p_warga
   where i.id = any(p_items) and i.aktif and (i.warga is null or i.warga = p_warga)
     and not exists (select 1 from transaksi t, jsonb_array_elements(t.items) x
                      where t.warga = p_warga and t.status = 'lunas' and x->>'id' = i.id);
  if v_sub is null or jsonb_array_length(v_items) <> cardinality(p_items) then
    raise exception 'Tagihan tidak valid atau sudah lunas';
  end if;
  update transaksi set status = 'batal' where status = 'menunggu'
     and (warga = p_warga or created_at < now() - interval '1 day');
  -- kode unik: total tidak dipakai pesanan lain dalam 24 jam terakhir
  for v_kode in select g from generate_series(1, 499) g order by random() loop
    continue when exists (select 1 from transaksi where total = v_sub + v_kode and created_at > now() - interval '1 day');
    begin
      insert into transaksi (warga, items, subtotal, kode_unik, total)
      values (p_warga, v_items, v_sub, v_kode, v_sub + v_kode) returning * into v_row;
      return to_jsonb(v_row);
    exception when unique_violation then null;
    end;
  end loop;
  raise exception 'Kode unik habis, coba lagi besok';
end $$;

create or replace function status_pesanan(p_id text) returns text language sql stable security definer set search_path = public as
$$ select status from transaksi where id = p_id $$;

-- Hanya worker (secret key) yang boleh memanggil ini.
create or replace function catat_bayar(p_nominal int, p_kunci text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_notif bigint; v_trx text;
begin
  insert into notifikasi (kunci, nominal) values (p_kunci, p_nominal)
    on conflict (kunci) do nothing returning id into v_notif;
  if v_notif is null then return jsonb_build_object('ok', true, 'duplikat', true); end if;
  select id into v_trx from transaksi
   where total = p_nominal and status in ('menunggu','batal') and created_at > now() - interval '1 day'
   order by (status = 'menunggu') desc, created_at desc limit 1 for update;
  if v_trx is not null then
    update transaksi set status = 'lunas', paid_at = now() where id = v_trx;
    update notifikasi set cocok = v_trx where id = v_notif;
  end if;
  return jsonb_build_object('ok', true, 'cocok', v_trx is not null);
end $$;

create or replace function simpan_peraturan(p_baris text[]) returns void
language plpgsql security invoker set search_path = public as $$
begin
  if not is_admin() then raise exception 'Bukan admin'; end if;
  delete from peraturan where true;
  insert into peraturan (urut, isi) select n, b from unnest(p_baris) with ordinality as u(b, n);
end $$;

-- Tampilan publik: TANPA nomor HP.
create or replace view warga_publik as select id, nama, no_rumah, status, riwayat_status from warga;
create or replace view transaksi_publik as
  select id, warga, items, subtotal, kode_unik, total, created_at, paid_at from transaksi where status = 'lunas';

-- ===== Hak akses =====
alter table warga enable row level security;
alter table items enable row level security;
alter table transaksi enable row level security;
alter table peraturan enable row level security;
alter table admins enable row level security;
alter table notifikasi enable row level security;

revoke all on warga, items, transaksi, peraturan, admins, notifikasi, warga_publik, transaksi_publik from anon, authenticated;
grant select on warga_publik, transaksi_publik, items, peraturan to anon, authenticated;
grant select, insert, update, delete on warga, items, transaksi, peraturan to authenticated;
grant select on notifikasi to authenticated;
grant all on warga, items, transaksi, peraturan, admins, notifikasi to service_role;

do $$ declare t text; begin
  foreach t in array array['warga','items','transaksi','peraturan','notifikasi'] loop
    execute format('drop policy if exists admin_semua on %I', t);
    execute format('create policy admin_semua on %I for all to authenticated using (is_admin()) with check (is_admin())', t);
  end loop;
end $$;
drop policy if exists baca_items on items;
create policy baca_items on items for select to anon, authenticated using (true);
drop policy if exists baca_peraturan on peraturan;
create policy baca_peraturan on peraturan for select to anon, authenticated using (true);

revoke execute on function catat_bayar(int, text), buat_pesanan(bigint, text[]), status_pesanan(text), simpan_peraturan(text[]) from public, anon, authenticated;
grant execute on function buat_pesanan(bigint, text[]), status_pesanan(text) to anon, authenticated;
grant execute on function simpan_peraturan(text[]) to authenticated;
grant execute on function is_admin() to anon, authenticated;
grant execute on function catat_bayar(int, text) to service_role;
