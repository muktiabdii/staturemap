# Deployment Wrapper — Instalasi Manual di VPS

## Apa ini

`staturemap-deploy` adalah entry point deployment terbatas. Hanya menerima
satu argumen (full 40-char lowercase hex commit SHA), menjalankan `deploy.sh`
sebagai root dari direktori production yang tetap. User `deploy` tidak mendapat
akses Docker secara langsung.

## Hardening yang diterapkan di wrapper

| Perlindungan | Implementasi |
|---|---|
| Shebang absolute | `#!/bin/bash` bukan `#!/usr/bin/env bash` — mencegah bash palsu dari PATH |
| PATH hardening | PATH di-set ke daftar direktori trusted saja, sebelum apapun dijalankan |
| Env injection | `BASH_ENV`, `ENV`, `CDPATH` di-unset sebelum baris logika pertama |
| Executable path | `flock`, `stat`, `printf` dipanggil via path absolute |
| Argumen | Hanya menerima tepat 1 argumen; regex `^[0-9a-f]{40}$` — tepat 40 hex lowercase |
| Concurrent deploy | `flock -n` non-blocking pada `/run/staturemap-deploy.lock` |
| Integrity check | `stat` memverifikasi `deploy.sh` owned root, tidak group-writable, tidak world-writable |
| IMAGE_TAG override | Wrapper `export IMAGE_TAG=<sha>`; deploy.sh menyimpan nilai sebelum `source .env` dan memulihkannya sesudah — `.env` tidak bisa menimpa SHA dari CI |

## Prasyarat

- Direktori production: `/srv/apps/staturemap/production/`
- Di dalamnya: `deploy.sh`, `docker-compose.prod.yml`, `.env` (chmod 600), `backups/`
- Semua file di production dir harus owned `root:root` dan tidak writable oleh group/others

## Langkah Instalasi (jalankan sebagai root)

```bash
# 1. Copy wrapper ke sbin
cp /srv/apps/staturemap/deploy/staturemap-deploy.sh \
   /usr/local/sbin/staturemap-deploy

# 2. Ownership root, permission 750 (rwxr-x---)
#    750 = root dapat tulis/execute; group root dapat execute; others tidak bisa baca
chown root:root /usr/local/sbin/staturemap-deploy
chmod 750 /usr/local/sbin/staturemap-deploy

# 3. Pastikan deploy.sh owned root dan tidak group/world writable
chown root:root /srv/apps/staturemap/production/deploy.sh
chmod 755 /srv/apps/staturemap/production/deploy.sh
# (755 sudah cukup — wrapper akan menolak jika group- atau world-writable)

# 4. Pastikan .env dan docker-compose.prod.yml owned root
chown root:root /srv/apps/staturemap/production/.env
chmod 600 /srv/apps/staturemap/production/.env
chown root:root /srv/apps/staturemap/production/docker-compose.prod.yml
chmod 644 /srv/apps/staturemap/production/docker-compose.prod.yml

# 5. Pastikan backups/ hanya bisa dibaca root
chown root:root /srv/apps/staturemap/production/backups
chmod 700 /srv/apps/staturemap/production/backups
```

## Sudoers (satu aturan, satu perintah)

Buat file sudoers baru **menggunakan visudo** (jangan edit langsung):

```bash
visudo -f /etc/sudoers.d/staturemap
```

Isi file (paste persis, termasuk 40 instance `[0-9a-f]`):

```sudoers
# Allow user 'deploy' to run ONLY the deployment wrapper with a 40-char hex SHA.
# No other sudo rights are granted. NOPASSWD because deployment runs in CI.
deploy ALL=(root) NOPASSWD: /usr/local/sbin/staturemap-deploy [0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]
```

> **Penting:** sudoers tidak mendukung regex PCRE `{40}`. Pola di atas adalah
> 40 instance `[0-9a-f]` yang harus dihitung dengan teliti. Verifikasi dengan
> menghitung karakter `[0-9a-f]` di baris tersebut sebelum simpan.

visudo akan menolak sintaks yang salah secara otomatis.

> **Keterbatasan sudoers:** Pola argumen `[0-9a-f]×40` di sudoers hanya
> memvalidasi bahwa setiap karakter adalah hex lowercase — sudoers tidak dapat
> memvalidasi panjang tepat. Wrapper sendiri yang memvalidasi tepat 40 karakter
> via bash regex `^[0-9a-f]{40}$`. Sudoers berfungsi sebagai lapisan pembatas
> pertama; wrapper adalah penjaga utama.

## Verifikasi pasca-instalasi (jalankan sebagai root)

```bash
# 1. Cek wrapper
ls -la /usr/local/sbin/staturemap-deploy
# Harus: -rwxr-x--- 1 root root

# 2. Cek deploy.sh
ls -la /srv/apps/staturemap/production/deploy.sh
# Harus: owned root, tidak group/world writable (mis. -rwxr-xr-x atau -rwxr-----)

# 3. Cek .env
ls -la /srv/apps/staturemap/production/.env
# Harus: -rw------- 1 root root

# 4. Pastikan deploy TIDAK punya sudo lain
sudo -l -U deploy
# Output harus menunjukkan HANYA satu perintah:
#   (root) NOPASSWD: /usr/local/sbin/staturemap-deploy [0-9a-f][0-9a-f]...

# 5. Pastikan deploy tidak bisa jalankan docker langsung
su - deploy -c 'docker ps'
# Harus: "permission denied" atau "Got permission denied while trying to connect"

# 6. Test rejection invalid SHA (tidak memerlukan image nyata)
sudo -u deploy sudo /usr/local/sbin/staturemap-deploy latest
# Harus: 'Error: "latest" is not a valid full 40-character hex commit SHA.'

sudo -u deploy sudo /usr/local/sbin/staturemap-deploy abc123
# Harus: 'Error: "abc123" is not a valid ...'

sudo -u deploy sudo /usr/local/sbin/staturemap-deploy
# Harus: 'Error: expected exactly 1 argument, got 0.'

sudo -u deploy sudo /usr/local/sbin/staturemap-deploy a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2 extra
# Harus: 'Error: expected exactly 1 argument, got 2.'

# 7. Test group-writable rejection
chmod g+w /srv/apps/staturemap/production/deploy.sh
sudo -u deploy sudo /usr/local/sbin/staturemap-deploy a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2
# Harus: 'Error: ...is group-writable...'
chmod g-w /srv/apps/staturemap/production/deploy.sh   # restore

# 8. Test lock (jalankan dua terminal secara bersamaan)
# Terminal 1: sleep 60 | flock /run/staturemap-deploy.lock cat
# Terminal 2: sudo -u deploy sudo /usr/local/sbin/staturemap-deploy a1b2...
# Terminal 2 harus: 'Error: another deployment is already in progress'

# 9. Test environment injection tidak bekerja
BASH_ENV=/tmp/evil.sh sudo -u deploy sudo /usr/local/sbin/staturemap-deploy latest
# BASH_ENV harus diabaikan (wrapper melakukan unset BASH_ENV di awal)
# Output tetap harus berupa rejection invalid SHA, bukan eksekusi /tmp/evil.sh
```

## Contoh pemanggilan (CI / GitHub Actions)

Dari GitHub Actions (SSH masuk sebagai user `deploy`):

```bash
sudo /usr/local/sbin/staturemap-deploy "${{ github.sha }}"
```

## Ringkasan permission seluruh file

| File/Dir | Owner | Chmod | Alasan |
|---|---|---|---|
| `/usr/local/sbin/staturemap-deploy` | root:root | 750 | Hanya root yang bisa tulis; group root dapat execute via sudo; others tidak bisa baca |
| `/srv/apps/staturemap/production/deploy.sh` | root:root | 755 | Wrapper menolak jika group/world writable |
| `/srv/apps/staturemap/production/.env` | root:root | 600 | Credential tidak terbaca siapapun selain root |
| `/srv/apps/staturemap/production/docker-compose.prod.yml` | root:root | 644 | Dapat dibaca, tidak dapat diubah oleh non-root |
| `/srv/apps/staturemap/production/backups/` | root:root | 700 | Backup hanya terbaca root |
| `/etc/sudoers.d/staturemap` | root:root | 440 | Sudoers wajib tidak world-readable |

## Hal yang belum dapat diverifikasi secara otomatis

- Perilaku tepat sudoers dengan pola 40×`[0-9a-f]` di lingkungan sudo nyata —
  perlu diuji di VPS setelah instalasi.
- Efek `sudo env_reset` / `env_keep` pada environment yang diteruskan —
  konfigurasi sudoers default Ubuntu mengaktifkan `env_reset` yang membersihkan
  sebagian besar env vars sebelum menjalankan perintah. Wrapper melakukan
  unset secara eksplisit sebagai defense-in-depth, bukan sebagai satu-satunya
  perlindungan.
