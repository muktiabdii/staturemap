# Domain Rules — Stature & StatureMap

Aturan domain yang tidak boleh dilanggar. Rujukan kebutuhan: `PRD.md` (ID MOB/WEB/DAT/NFR/AC).
Jika ada yang ambigu atau bertentangan dengan PRD.md, tanyakan ke user — jangan menebak.

## 1. Identitas & Idempotensi

- Profil anak: kunci idempotensi `change_id` (satu per operasi perubahan). Skrining: `screening_id`.
- Profil anak juga dilindungi OCC berbasis `server_version` (bagian 1A). Idempotensi `change_id` dan OCC adalah dua mekanisme terpisah dengan kode error berbeda (`IDEMPOTENCY_CONFLICT` vs `VERSION_CONFLICT`).
- `payload_hash` pada `profile_change_operations` membedakan hasil:

| Kondisi | Tindakan | receipt_status | error_code |
|---|---|---|---|
| `change_id` baru, `child_id` belum ada, `base_version` `0` atau kosong | Buat profil, `server_version = 1` | `ACCEPTED` | — |
| `change_id` baru, `child_id` sudah ada, `base_version` = `server_version` | Perbarui profil, `server_version` naik 1 | `ACCEPTED` | — |
| `change_id` baru, `child_id` sudah ada, `base_version` ≠ `server_version` (termasuk `0`) | Tidak diterapkan; kembalikan `server_record` | `CONFLICT` | `VERSION_CONFLICT` |
| `change_id` baru, `child_id` sudah ada, `base_version` kosong | Tidak diterapkan; kembalikan `server_record` | `REJECTED` | `BASE_VERSION_REQUIRED` |
| `change_id` sudah ada, payload sama | Tidak diterapkan ulang | `ALREADY_RECEIVED` | — |
| `change_id` sudah ada, payload beda | Tidak diterapkan | `CONFLICT` | `IDEMPOTENCY_CONFLICT` |
| Tidak valid / di luar kewenangan | Tidak diterapkan | `REJECTED` | sesuai penyebab |

- Skrining: `screening_id` baru + valid → `ACCEPTED`; sudah ada + payload sama → `ALREADY_RECEIVED`; sudah ada + payload beda → `CONFLICT`; tidak valid, profil tidak ada, profil di luar wilayah kerja Nakes (`FORBIDDEN_REGION`), atau profil `INACTIVE` → `REJECTED`.
- Pemeriksaan idempotensi `change_id` selalu didahulukan sebelum pemeriksaan versi: pengiriman ulang `change_id` yang sudah diterapkan tetap `ALREADY_RECEIVED` walaupun `base_version` sudah usang.
- Early idempotency check dilakukan **sebelum** transaksi dibuka. Jika `change_id` sudah ada, return langsung tanpa transaksi.
- Dalam transaksi: buat atau perbarui `children` dulu (update bersyarat versi, bagian 1A), lalu insert `profile_change_operations`. Urutan ini wajib karena `profile_change_operations.child_id` adalah FK ke `children`.
- Race condition: jika dua request bersamaan lolos early check dan bertabrakan di PK `change_id`, yang kalah re-read record existing dan return `ALREADY_RECEIVED`/`IDEMPOTENCY_CONFLICT`. Penanganan `P2002` (`parseUniqueViolation`) memeriksa `meta.modelName` (bila ada) dan kecocokan persis single-column PK/constraint (`change_id`/`changeid`/`profile_change_operations_pkey` vs `child_id`/`childid`/`children_pkey`); target komposit atau tidak dikenal dilempar ulang. Jika update bersyarat versi gagal, `change_id` diperiksa ulang **sebelum** memutuskan `VERSION_CONFLICT`, sehingga pengiriman ulang yang sama dan bersamaan tetap `ALREADY_RECEIVED`.
- `profile_change_operations` menyimpan `base_version` dan `result_version` operasi yang diterapkan. `ALREADY_RECEIVED` mengembalikan `result_version` tersimpan sebagai `server_version` (baris lama yang `NULL` memakai versi profil saat ini).
- Hasil `CONFLICT` dan `REJECTED` tidak dicatat di `profile_change_operations`, sehingga klien dapat mengirim ulang setelah konflik diselesaikan.
- Payload yang ditolak validasi tidak dicatat di `profile_change_operations`.
- Pengiriman ulang tidak boleh menghasilkan baris duplikat.

## 1A. Optimistic Concurrency Control (OCC) Profil

Berlaku untuk `children` (kebutuhan: PRD risiko "perubahan server yang menimpa perubahan lokal", WEB-01, WEB-10, MOB-08). Menggantikan aturan lama "profil: last-write-wins".

- **`server_version`**: integer dikelola backend pada `children.server_version` (migration `20261226110800_add_child_server_version_occ`; constraint `children_server_version_check` `>= 1`, `profile_change_operations_base_version_check` `IS NULL OR >= 0`, `profile_change_operations_result_version_check` `IS NULL OR >= 1`). Profil baru bernilai `1`. Setiap perubahan profil yang berhasil menaikkannya tepat `1`: push Nakes, Admin PATCH, dan Admin deactivate (hanya saat transisi `ACTIVE → INACTIVE`). Seed (`prisma/seeds/index.ts`) juga menyetel `1` saat create dan increment `1` saat update. Method generik `update`/`upsert`/`delete` pada `ChildRepository` di-override agar melempar error. Klien tidak pernah menentukan nilainya.
- **`base_version`** (field request push profil): versi server terakhir yang diketahui perangkat.
  - `0` → membuat profil baru (`child_id` belum ada di server). Klien versi baru selalu mengirim `0` untuk create.
  - `> 0` → memperbarui profil existing; harus sama dengan `server_version` saat ini.
  - Kosong → hanya diterima untuk **create klien lama** dan hanya jika `child_id` belum ada. Jika `child_id` sudah ada, hasilnya `REJECTED` / `BASE_VERSION_REQUIRED` beserta `server_record`. Pengecualian kompatibilitas ini tidak pernah mengizinkan update tanpa versi.
  - Negatif atau bukan integer → `REJECTED` / `VALIDATION_ERROR`.
  - `base_version` tidak ikut dalam `payload_hash`.
- **Urutan evaluasi** push profil:
  1. validasi bentuk (`pushChildSchema` → `VALIDATION_ERROR`);
  2. duplikat `child_id` (case-insensitive) di antara item valid bentuk (`DUPLICATE_CHILD_IN_BATCH`);
  3. keberadaan wilayah kerja Nakes (`WORK_REGION_NOT_FOUND`);
  4. pemeriksaan `change_id` (idempotensi: `ALREADY_RECEIVED` / `IDEMPOTENCY_CONFLICT`);
  5. di dalam transaksi: bila anak belum ada, `base_version > 0` → `CHILD_NOT_FOUND`, `0`/kosong → `createMany(skipDuplicates)` (`server_version = 1`); bila anak sudah ada dan `base_version > 0`, conditional `updateMany`;
  6. bila write 0 baris (atau `base_version` kosong/`0` pada anak existing), klasifikasi ulang berurutan: `change_id` → keberadaan (`CHILD_NOT_FOUND`) → wilayah (`FORBIDDEN_REGION`, tanpa snapshot) → `INACTIVE` (`CHILD_INACTIVE`, dengan snapshot) → `base_version` kosong (`BASE_VERSION_REQUIRED`, dengan snapshot) → versi tidak cocok (`VERSION_CONFLICT`, dengan snapshot).
- **Atomik**: pemeriksaan versi dan update dilakukan dalam satu statement bersyarat (`WHERE child_id, assigned_region_id, record_status = ACTIVE, server_version = base_version`), bukan baca-lalu-tulis, dengan `updated_at` diisi eksplisit bersama increment `server_version`. Kenaikan versi oleh Admin juga satu statement (`deactivateByAdmin` memakai `updateMany` bersyarat `record_status = ACTIVE` dan mengisi `updated_at` eksplisit). Tidak ada panggilan jaringan di dalam transaksi.
- **Tidak ada automatic merge.** Update basi ditolak dan tidak pernah menimpa data server. Penyelesaian konflik dilakukan di sisi aplikasi.
- **`server_record`**: snapshot profil terbaru di server, wajib ada pada `VERSION_CONFLICT` dan `BASE_VERSION_REQUIRED`; berisi `child_id`, `name`, `date_of_birth`, `gender`, `address`, `record_status`, `server_version`, `updated_at`. Snapshot hanya diberikan untuk profil di wilayah kerja Nakes yang terautentikasi, dan **tidak pernah** disimpan di `sync_logs`.
- **Nakes tidak boleh mengedit profil `INACTIVE`**: `REJECTED` / `CHILD_INACTIVE` (disertai `server_record`). Admin tetap dapat memperbarui profil `INACTIVE`.
- **Wilayah**: update Nakes wajib memvalidasi `assigned_region_id` profil terhadap wilayah kerja dari token. Profil di wilayah lain → `REJECTED` / `FORBIDDEN_REGION` tanpa snapshot.
- **Duplikat dalam batch**: jika `child_id` yang sama muncul lebih dari sekali dalam satu `children`, **seluruh** kemunculannya ditolak dengan `REJECTED` / `DUPLICATE_CHILD_IN_BATCH`; tidak ada yang diterapkan dan tidak ada `change_id` yang dicatat. Perbandingan `child_id` tidak peka huruf besar/kecil.
- **Pull**: setiap item membawa `server_version`. Setiap kenaikan `server_version` wajib ikut memperbarui `updated_at` agar cursor `(updated_at, child_id)` tetap benar. Cursor internal memakai `cursor_updated_at` dari PostgreSQL (`to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`) untuk menjaga presisi mikrodetik `TIMESTAMPTZ(6)`, terpisah dari `updated_at` di respons profil (`toISOString()`). Query cursor divalidasi dengan `pullCursorSchema` (ISO 8601 ber-offset maks 6 digit pecahan dan UUID RFC via `z.uuid()`). Tidak boleh ada raw SQL yang memodifikasi `children` tanpa menaikkan versi.
- **Skrining independen**: hasil push profil (`ACCEPTED`, `CONFLICT`, `REJECTED` apa pun, termasuk `VERSION_CONFLICT` dan `BASE_VERSION_REQUIRED`) tidak otomatis menolak skrining. Lihat bagian 3 dan 4.

## 2. Status Penerimaan ≠ Status Pemrosesan (NFR-REL-04)

- `receipt_status`: `ACCEPTED | ALREADY_RECEIVED | REJECTED | CONFLICT`
- `processing_status`: `NOT_REQUIRED | PENDING | PROCESSING | COMPLETED | FAILED`
- `ACCEPTED` TIDAK berarti pemrosesan selesai. Jangan pernah menggabungkan keduanya.
- Profil anak: `processing_status = NOT_REQUIRED`.
- Skrining MANUAL: `NOT_REQUIRED`. Skrining GPS: mengikuti worker (`PENDING → PROCESSING → COMPLETED/FAILED`).
- `ALREADY_RECEIVED`: `processing_status` mencerminkan kondisi entitas yang diterima sebelumnya.
- Pemetaan ke status lokal aplikasi dilakukan dengan memeriksa `error_code` **lebih dulu**, baru `receipt_status` (profil):

| `receipt_status` | `error_code` | Status lokal | `server_record` |
|---|---|---|---|
| `ACCEPTED` / `ALREADY_RECEIVED` | — | `SYNCED` | — |
| `CONFLICT` | `VERSION_CONFLICT` | `CONFLICT` | wajib |
| `REJECTED` | `BASE_VERSION_REQUIRED` | `CONFLICT` | wajib |
| `CONFLICT` | `IDEMPOTENCY_CONFLICT` | `FAILED` | — |
| `REJECTED` | `CHILD_INACTIVE` | `FAILED` | ada (informasi) |
| `REJECTED` | `FORBIDDEN_REGION`, `CHILD_NOT_FOUND`, `DUPLICATE_CHILD_IN_BATCH`, `VALIDATION_ERROR`, `WORK_REGION_NOT_FOUND`, dan error lain | `FAILED` | — |
| `REJECTED` | `SERVER_ERROR` | tetap dicoba ulang (lihat di bawah) | — |

- Status `CONFLICT` lokal berarti profil lokal tidak ditimpa dan versi server (`server_record`) disimpan aplikasi di `pending_server_changes` untuk diselesaikan pengguna. Backend tidak melakukan merge.
- `SERVER_ERROR` dianggap sementara: aplikasi mengulang pengiriman dengan jeda bertahap, maksimal 5 kali. Setelah percobaan habis aplikasi menetapkan error lokal `RETRY_EXHAUSTED` dan status `FAILED`. `RETRY_EXHAUSTED` dibuat oleh aplikasi, tidak pernah dikirim backend.
- Aplikasi versi lama hanya memetakan lewat `receipt_status` (`ACCEPTED`/`ALREADY_RECEIVED` → `SYNCED`; `REJECTED`/`CONFLICT` → `FAILED`); data server tetap tidak tertimpa.
- `processing_status` tidak mengubah arti `SYNCED`.
- **Status profil terpisah dari status skrining**: hasil sinkronisasi profil ditentukan hanya oleh hasil item profil itu sendiri. Kegagalan memproses skrining — termasuk `QUEUE_ENQUEUE_FAILED` pada skrining GPS (`receipt_status = ACCEPTED`, `processing_status = FAILED`) — tidak pernah mengubah profil yang sudah `ACCEPTED` menjadi gagal. Sebaliknya, status profil tidak menentukan status skrining.

## 3. Batch Sync

- Maks 50 profil dan 100 skrining per permintaan; lebih dari itu → `400`.
- Setiap entitas diproses **independen**; kegagalan satu entitas tidak menggagalkan entitas lain.
- Profil diproses lebih dulu, lalu skrining. Profil baru dan skriningnya boleh dikirim dalam satu permintaan.
- Skrining divalidasi **independen** dari hasil push profil dalam batch yang sama. Setelah idempotency check `screening_id`, urutan pemeriksaan adalah: wilayah kerja Nakes tersedia (`WORK_REGION_NOT_FOUND`, berlaku untuk GPS dan MANUAL), profil ada (`CHILD_NOT_FOUND`), berada di wilayah kerja Nakes (`FORBIDDEN_REGION`), dan `ACTIVE` (`CHILD_INACTIVE`). `VERSION_CONFLICT`, `BASE_VERSION_REQUIRED`, `DUPLICATE_CHILD_IN_BATCH`, atau penolakan edit profil lainnya tidak menolak skrining jika profil tetap ada, valid, dan dapat diakses.

## 4. Profil & Skrining

- Skrining baru hanya diterima jika profil ada dan `ACTIVE`. Jika `INACTIVE` → `REJECTED` dengan `error_code = CHILD_INACTIVE`.
- Penonaktifan tidak menghapus riwayat. Tidak ada hard delete untuk akun, profil, maupun skrining.
- Profil memakai OCC berbasis `server_version` (bagian 1A): update basi ditolak, tidak ada automatic merge, dan tidak ada last-write-wins untuk push Nakes. `record_status` (ACTIVE/INACTIVE) selalu ditentukan server.
- Nakes tidak boleh mengedit profil `INACTIVE` (`CHILD_INACTIVE`).
- Skrining dari Nakes hanya diterima untuk profil di wilayah kerjanya; profil di wilayah lain → `REJECTED` / `FORBIDDEN_REGION`. Pemeriksaan wilayah dilakukan sebelum pemeriksaan status agar status profil wilayah lain tidak terbuka.
- Skrining immutable setelah dibuat dan hanya menyimpan kelas akhir (tanpa probabilitas).
- Nakes hanya membuat/memperbarui profil di wilayah kerjanya. Admin dapat melihat, memperbarui, dan menonaktifkan seluruh profil (WEB-10); perubahan Admin tidak mengubah wilayah penugasan awal. Setiap update dan deactivate oleh Admin yang berhasil menaikkan `server_version` (satu statement atomik) dan `updated_at`, sehingga push basi dari perangkat menjadi `VERSION_CONFLICT`. Deactivate pada profil yang sudah `INACTIVE` bersifat idempoten dan tidak menaikkan versi. Admin tidak membawa `base_version`.
- Akun yang dinonaktifkan: tidak bisa login dan tidak bisa mengakses API (`403`), tetapi datanya dipertahankan.

## 5. Lokasi & Wilayah

- Server TIDAK mempercayai `assigned_region_code`, `created_by_user_id`, atau `updated_by_user_id` dari payload. Selalu diturunkan dari token dan akun Nakes yang terautentikasi.
- Nakes punya tepat satu `work_region_code` berlevel `VILLAGE`; Admin `NULL`. Validasi level dilakukan di backend (bukan hanya FK).
- `location_source = GPS` → `location` wajib, `manual_region_code` harus NULL. `MANUAL` → sebaliknya.
- MANUAL: wilayah wajib sama dengan wilayah kerja Nakes dan berlevel `VILLAGE`. Backend langsung mengisi `resolved_region_code` dan `region_resolution_status = RESOLVED`.
- GPS: simpan baris skrining dalam transaksi dengan `region_resolution_status = PENDING`, lalu enqueue pekerjaan **setelah transaksi commit**. Wilayah ditentukan lewat point-in-polygon PostGIS (tanpa reverse geocoding eksternal).
- Catatan yang wilayahnya belum/tidak bisa ditentukan TIDAK boleh masuk agregasi peta. Belum ada mekanisme pemrosesan ulang untuk skrining GPS yang gagal resolusi.
- `region_resolution_status`: `PENDING | RESOLVED | UNRESOLVED | FAILED`.

## 6. Worker / Antrean

- Payload job BullMQ wajib membawa `sync_log_id`, agar worker memperbarui baris `sync_logs` yang tepat.
- Gagal enqueue → `processing_status` dan `region_resolution_status` = `FAILED`, `error_code = QUEUE_ENQUEUE_FAILED`. Respons penerimaan tetap `ACCEPTED`.
- Gagal diproses worker → keduanya `FAILED`, `error_code = WORKER_PROCESSING_FAILED`.
- `PENDING` hanya dipakai jika job berhasil masuk antrean; berubah `PROCESSING` saat worker mulai.
- Baris `sync_logs` untuk screening GPS ditulis **atomik bersama baris screening** dalam satu transaksi DB, sebelum enqueue. Jika enqueue gagal, status pada baris yang sudah ada diupdate ke `FAILED`.
- Tidak ada panggilan jaringan (termasuk enqueue ke Redis) di dalam transaksi database.
- Satu baris `sync_logs` = satu upaya pengiriman satu entitas (pengiriman ulang = baris baru). Log tidak menyimpan salinan payload atau data pribadi anak.
- `sync_logs.child_id` selalu `NULL` untuk `entity_type = SCREENING` (constraint `sync_logs_entity_reference_check`). `child_id` hanya diisi untuk `entity_type = CHILD`, dan hanya jika child row ada di DB (tidak diisi untuk status `REJECTED`).

## 7. Privasi & Otorisasi

- Public API HANYA mengembalikan agregat per wilayah (jumlah skrining, distribusi klasifikasi). Tidak ada identitas anak, koordinat individual, atau catatan individual.
- Agregasi dihitung langsung dari `screenings` berdasarkan `resolved_region_code` (tanpa tabel agregat terpisah).
- Pembatasan akses diterapkan di service/repository saat data diambil, bukan hanya di UI.
- Nakes hanya mengakses profil di wilayah kerjanya. Admin mengakses seluruh wilayah sesuai kewenangan.
- Masa tenggang offline 7 hari hanya untuk fungsi lokal di aplikasi; **backend tidak pernah menerima token kedaluwarsa** (`401`).

## 8. Endpoint Sinkronisasi

Prefiks `/api/v1`. Format JSON, bearer access token.

| Endpoint | Fungsi |
|---|---|
| `POST /api/v1/sync/push` | Kirim profil + skrining dalam satu permintaan |
| `GET /api/v1/sync/pull?cursor={cursor}` | Tarik perubahan profil sesuai wilayah kerja Nakes (tanpa riwayat skrining) |
| `GET /api/v1/reference/regions?version={version}` | Data wilayah relevan + penanda versi |

- Respons push: HTTP `200` dengan hasil **per entitas**: `entity_id`, `change_id` (khusus profil), `receipt_status`, `processing_status`, `error_code`, `error_message`. Hasil profil juga memuat `server_version` dan `server_record` (bagian 1A).
- Payload push — profil: `child_id`, `change_id`, `base_version`, `name`, `date_of_birth`, `gender`, `address`. Skrining: `screening_id`, `child_id`, `age_months`, `gender`, `height_cm`, `classification`, `screened_at`, `location_source`, `location` (hanya GPS), `manual_region_code` (hanya MANUAL).
- Pull: `next_cursor` dan `has_more` dikelola backend. Hanya profil di wilayah kerja Nakes (baru, diperbarui, dan perubahan `record_status`). Setiap item memuat `server_version`.
- Regions: jika `version` berbeda dari versi server, kembalikan daftar wilayah relevan (wilayah kerja Nakes + wilayah induknya) beserta penanda versi.

| HTTP | Kondisi |
|---|---|
| `200` | Diproses, hasil per entitas tersedia |
| `400` | Struktur tidak valid / batas batch terlampaui |
| `401` | Token tidak ada atau kedaluwarsa |
| `403` | Akun nonaktif atau tidak berwenang |
| `5xx` | Gangguan backend |

## 9. Prisma + PostGIS

- Prisma tidak mendukung `geometry` secara native: gunakan `Unsupported("geometry(Point, 4326)")` untuk `screenings.location` dan tipe geometry untuk `administrative_regions.boundary`.
- Ekstensi PostGIS dan indeks GiST dibuat lewat **migrasi SQL manual**, bukan dari `schema.prisma`.
- Query spasial raw (`$queryRaw`) HANYA di `SpatialRepository` (`src/server/repositories/spatial.repository.ts`) dan WAJIB parameterized (tagged template), tidak boleh string-concatenate. Pengecualian non-spasial yang ada: `ChildRepository.findForPull` (keyset cursor `(updated_at, child_id)` dan `to_char` mikrodetik), juga wajib parameterized.
- Foreign key memakai `onDelete: Restrict`. Tidak memakai `deletedAt`; penonaktifan via `record_status`/`account_status`.
- Nilai domain: `gender` (`MALE|FEMALE`), `classification` (`SEVERELY_STUNTED|STUNTED|NORMAL|TALL`), `location_source` (`GPS|MANUAL`), `age_months` 0–60, `height_cm` > 0.

## 10. Skenario Test Wajib

- Kirim ulang `change_id`/`screening_id` yang sama → `ALREADY_RECEIVED`, tanpa duplikasi
- ID sama dengan payload berbeda → `CONFLICT`
- Skrining untuk profil `INACTIVE` → `REJECTED` (`CHILD_INACTIVE`)
- Kegagalan satu entitas dalam batch tidak menggagalkan entitas lain
- Batas batch (50/100) → `400`
- Lokasi MANUAL di luar wilayah kerja Nakes → `REJECTED`
- Akses per role: Nakes (wilayah lain), Admin, Publik (agregat tanpa identitas/koordinat)
- Akun `INACTIVE` → `403`
- Gagal enqueue → `ACCEPTED` + `processing_status = FAILED`
- Pull tidak menyertakan skrining dan hanya mengembalikan profil di wilayah kerja Nakes
- Pull menyertakan `server_version` pada setiap profil
- Create dengan `base_version` `0` atau kosong untuk `child_id` baru → `ACCEPTED`, `server_version = 1`
- Update dengan `base_version` sama dengan versi server → `ACCEPTED`, versi naik 1
- `base_version` tidak cocok (termasuk `0` pada profil existing) → `CONFLICT` / `VERSION_CONFLICT` + `server_record`, data server tidak berubah
- `base_version` kosong pada profil existing → `REJECTED` / `BASE_VERSION_REQUIRED` + `server_record`, data server tidak berubah
- Pengiriman ulang `change_id` yang sama dengan `base_version` basi → `ALREADY_RECEIVED`; pengiriman ulang bersamaan → satu `ACCEPTED`, sisanya `ALREADY_RECEIVED`
- `change_id` sama dengan payload beda → `CONFLICT` / `IDEMPOTENCY_CONFLICT`
- Edit Nakes pada profil `INACTIVE` → `REJECTED` / `CHILD_INACTIVE`; profil wilayah lain → `REJECTED` / `FORBIDDEN_REGION` tanpa snapshot
- `child_id` duplikat dalam satu batch → seluruh kemunculan `REJECTED` / `DUPLICATE_CHILD_IN_BATCH`
- Admin update/deactivate menaikkan `server_version`; dua deactivate bersamaan menaikkan versi tepat sekali
- Skrining tetap diterima ketika profil `VERSION_CONFLICT`/`BASE_VERSION_REQUIRED`; skrining untuk profil wilayah lain → `REJECTED` / `FORBIDDEN_REGION`
- `QUEUE_ENQUEUE_FAILED` pada skrining tidak mengubah hasil profil yang sudah `ACCEPTED`
- `server_record` tidak tersimpan di `sync_logs`
