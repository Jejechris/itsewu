# Panduan Menyalakan & Koneksi Database PostgreSQL Lokal — ITSEWU

Panduan ringkas untuk **Jesen, Samata, dan Rafie** cara menyalakan server PostgreSQL dengan Docker serta menghubungkannya ke **DBX** (atau DBeaver/pgAdmin) dan aplikasi **Next.js**.

---

## 1. Detail Koneksi (Untuk DBX & Next.js)

| Parameter | Nilai |
| :--- | :--- |
| **Host** | `localhost` |
| **Port** | `5432` |
| **Database** | `itsewu_db` |
| **Username** | `postgres` |
| **Password** | `itsewu_dev_password` |
| **SSL Mode** | `disable` *(lokal)* |

**Connection String (untuk `.env.local` Next.js nanti):**
```env
DATABASE_URL=postgresql://postgres:itsewu_dev_password@localhost:5432/itsewu_db
```

---

## 2. Perintah Harian (Jalankan di Folder `itsewu-fp-sbd`)

1. **Pastikan aplikasi Docker Desktop sudah terbuka** (ikon hijau / *Engine running*).
2. **Menyalakan database** *(saat mulai ngoding / demo)*:
   ```powershell
   docker compose up -d
   ```
3. **Cek apakah database sudah menyala (`healthy`):**
   ```powershell
   docker ps
   ```
4. **Mematikan database sementara** *(data tetap aman tersimpan di volume)*:
   ```powershell
   docker compose stop
   ```
5. **Reset total dari nol** *(jika ingin menghapus seluruh isi data & ulang dari bersih)*:
   ```powershell
   docker compose down -v
   docker compose up -d
   ```

---

## 3. Urutan Menjalankan Skrip SQL di DBX

1. `sql/01_ddl.sql` *(buat 11 tabel + 19 FK + constraint + indeks)*
2. `sql/02_seed.sql` *(isi data uji Personal & Organisasi)*
3. `sql/03_views.sql` *(buat 3 VIEW ringkasan)*
4. `sql/04_queries.sql` *(18 query analitik — jalankan per blok untuk screenshot Bab 4)*
5. `sql/05_tests.sql` *(Bagian A & B langsung jalan; Bagian C `C1`–`C9` sorot 1 per 1 untuk screenshot error constraint Bab 5)*
