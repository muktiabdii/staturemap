# StatureMap — Deployment, Rollback, dan Restore

Dokumen ini mendampingi `deploy/deploy.sh` dan `docker-compose.prod.yml`.

## Urutan Deployment (deploy.sh)

1. Validasi `IMAGE_TAG` (wajib commit SHA 7–40 hex) dan environment wajib.
2. Pull tiga image (`app`, `worker`, `migrator`) pada tag yang sama.
3. Pastikan `db` dan `redis` berjalan dan healthy.
4. Backup PostgreSQL (`pg_dump` | gzip) ke `backups/pre-deploy-<SHA>-<timestamp>.sql.gz`.
5. Jalankan migrator one-shot (`--profile migrate run --rm migrator`).
6. Deploy `app` + `worker` pada SHA baru.
7. Verifikasi `GET /api/v1/health` di `http://127.0.0.1:3100/api/v1/health`.

Kegagalan pada langkah 1–5: app/worker yang sedang berjalan **tidak tersentuh**.
Kegagalan pada langkah 7: container baru berjalan namun tidak sehat — instruksi
rollback ditampilkan, **restore database tidak pernah otomatis**.

## Prasyarat di VPS

- Direktori: `/srv/apps/staturemap/production/` berisi `docker-compose.prod.yml`,
  `.env`, dan `backups/`.
- `deploy.sh` ditempatkan di `/srv/apps/staturemap/deploy.sh`.
- User yang menjalankan harus punya akses `docker` (mekanisme sudo terbatas
  untuk user `deploy` dibahas terpisah — di luar scope dokumen ini).
- `docker login ghcr.io` telah dilakukan dengan PAT scope `read:packages`.

## Rollback (image only)

Rollback mengembalikan **hanya app dan worker** ke SHA image sebelumnya.
Database **tidak diubah sama sekali**.

```bash
cd /srv/apps/staturemap/production

# 1. Cari SHA image yang sebelumnya sehat (mis. dari log deploy.sh
#    atau riwayat: docker compose -p staturemap-prod ps, atau cat .env backup)
# 2. Set IMAGE_TAG ke SHA lama
vi .env   # IMAGE_TAG=<previous-sha>

# 3. Re-deploy hanya app + worker
docker compose -p staturemap-prod --env-file .env \
  -f docker-compose.prod.yml up -d app worker

# 4. Verifikasi
curl -fsS http://127.0.0.1:3100/api/v1/health
```

### Batasan rollback

- **Rollback image hanya aman jika schema database masih kompatibel** dengan
  kode versi lama. Migration Prisma sudah maju (mis. kolom baru NOT NULL
  ditambahkan); app versi lama mungkin gagal pada query yang tidak mengenal
  schema baru.
- Aturan praktis: migration **aditif** (tambah kolom nullable, tabel baru)
  → rollback image aman. Migration yang mengubah/menghapus struktur →
  rollback image kemungkinan tidak cukup; pertimbangkan restore.
- Worker lama dan app lama harus berversi sama (SHA sama) agar kontrak
  BullMQ job dan endpoint sinkron.

## Restore Database (emergency only)

Restore BUKAN bagian dari rollback normal. Gunakan hanya jika data rusak
atau migration menyebabkan kerusakan yang tidak bisa ditangani rollback image.

```bash
cd /srv/apps/staturemap/production

# 1. STOP app + worker (db tetap berjalan) agar tidak ada penulis lain
docker compose -p staturemap-prod --env-file .env \
  -f docker-compose.prod.yml stop app worker

# 2. Restore dari backup (unzip lalu pipe ke psql di dalam container db)
gunzip -c backups/<file-backup>.sql.gz | \
  docker compose -p staturemap-prod --env-file .env \
  -f docker-compose.prod.yml exec -T db \
  psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"

# 3. Jalankan ulang migrator untuk menyinkronkan schema metadata Prisma
docker compose -p staturemap-prod --env-file .env \
  -f docker-compose.prod.yml --profile migrate run --rm migrator

# 4. Start app + worker
docker compose -p staturemap-prod --env-file .env \
  -f docker-compose.prod.yml up -d app worker

# 5. Verifikasi
curl -fsS http://127.0.0.1:3100/api/v1/health
```

Catatan: restore menimpa isi database dengan kondisi saat backup dibuat.
Semua data setelah backup **hilang**. Backup lama tidak pernah dihapus
otomatis oleh script — rotasi manual.

## Isolasi Layanan Nusagizi

- Semua perintah compose memakai `-p staturemap-prod` (project name) — hanya
  container project StatureMap yang tersentuh.
- Tidak ada `docker system prune` / `docker volume prune` / cleanup global
  di script mana pun.
- Port yang dipakai: hanya `127.0.0.1:3100` (app). DB dan Redis tidak
  diekspos ke host.
- Nginx di host tidak dikonfigurasi oleh script ini.
