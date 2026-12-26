# API Contract — Stature & StatureMap

Ringkasan endpoint, payload, dan respons. Aturan di balik perilaku endpoint (idempotensi, status, lokasi, privasi) ada di `docs/domain-rules.md`. Kebutuhan produk ada di `PRD.md`.

Tanda **[Tetap]** = sudah ditetapkan oleh rancangan sistem. Tanda **[Usulan]** = bentuk yang diusulkan dan boleh disesuaikan; jika diubah, perbarui dokumen ini dan sisi mobile bersamaan.

---

## Konvensi Umum

| Hal | Ketentuan |
| --- | --- |
| Prefiks | `/api/v1` |
| Format | JSON, `Content-Type: application/json` |
| Auth | `Authorization: Bearer <access_token>` (kecuali endpoint publik dan login) |
| ID entitas | UUID (`child_id`, `screening_id`, `change_id`, `user_id`) |
| Penamaan field body | `snake_case` (konsisten dengan sync dan Room di mobile) |
| Penamaan key filter query | Nama field Prisma `camelCase` sesuai Query Contract di `AGENTS.md` (mis. `screenedAt[gte]`) |
| Waktu | ISO 8601 UTC (`2026-11-12T06:30:00Z`); tanggal lahir `YYYY-MM-DD` |
| Format respons non-sync | `apiResponse` / `paginatedResponse` / `errorResponse` (lihat `AGENTS.md`) |
| Format respons sync push | Hasil per entitas (bagian Sync) |

### Nilai domain

| Field | Nilai |
| --- | --- |
| `gender` | `MALE`, `FEMALE` |
| `classification` | `SEVERELY_STUNTED`, `STUNTED`, `NORMAL`, `TALL` |
| `location_source` | `GPS`, `MANUAL` |
| `record_status` | `ACTIVE`, `INACTIVE` |
| `account_status` | `ACTIVE`, `INACTIVE` |
| `role` | `ADMIN`, `NAKES` |
| `region_level` | `PROVINCE`, `REGENCY`, `DISTRICT`, `VILLAGE` |
| `receipt_status` | `ACCEPTED`, `ALREADY_RECEIVED`, `REJECTED`, `CONFLICT` |
| `processing_status` | `NOT_REQUIRED`, `PENDING`, `PROCESSING`, `COMPLETED`, `FAILED` |
| `region_resolution_status` | `PENDING`, `RESOLVED`, `UNRESOLVED`, `FAILED` |

### Status HTTP (seluruh API)

| Status | Kondisi |
| --- | --- |
| `200` | Sukses (sync push: hasil per entitas) |
| `201` | Resource dibuat |
| `400` | Struktur permintaan tidak valid / batas batch terlampaui |
| `401` | Token tidak ada, tidak valid, atau kedaluwarsa |
| `403` | Akun `INACTIVE` atau tidak berwenang |
| `404` | Data tidak ditemukan |
| `422` | Validasi gagal (endpoint non-sync) |
| `5xx` | Gangguan backend |

Error di level permintaan (`400`, `401`, `403`, `404`, `5xx`) selalu memakai bentuk umum:

```json
{ "message": "Pesan error", "statusCode": 401 }
```

### Matriks akses

| Kelompok endpoint | Publik | Nakes | Admin |
| --- | --- | --- | --- |
| `/auth/login` | ✔ | ✔ | ✔ |
| `/sync/*`, `/reference/regions` | — | ✔ | — |
| `/public/*` | ✔ | ✔ | ✔ |
| `/admin/*` | — | — | ✔ |

> Token kedaluwarsa tidak pernah diterima. Masa tenggang offline 7 hari hanya berlaku di aplikasi mobile untuk fungsi lokal; setiap pemanggilan API tetap memerlukan token yang berlaku (`401` → autentikasi ulang).

---

## 1. Autentikasi

### `POST /api/v1/auth/login` — [Tetap]

Dipakai Nakes (aplikasi) dan Admin (StatureMap). Tidak ada pendaftaran mandiri.

Request:

```json
{ "email": "nakes@example.com", "password": "••••••••" }
```

Respons `200` (format `apiResponse`):

```json
{
  "data": {
    "access_token": "<jwt>",
    "expires_at": "2026-11-12T13:30:00Z",
    "user": {
      "user_id": "0f6c1c1e-…",
      "name": "Siti Rahma",
      "email": "nakes@example.com",
      "role": "NAKES",
      "work_region_code": "3573010001"
    }
  },
  "message": "OK",
  "statusCode": 200
}
```

- `work_region_code`: kode wilayah kerja berlevel `VILLAGE` untuk Nakes; `null` untuk Admin. Aplikasi menyimpannya ke `local_user` dan memakainya sebagai wilayah kerja.
- `401` kredensial salah; `403` akun `INACTIVE`.
- <!-- TODO: putuskan masa berlaku token dan apakah ada refresh token; isi `expires_at` sesuai keputusan -->

---

## 2. Sinkronisasi (Nakes)

Semua endpoint di bagian ini memerlukan token Nakes yang berlaku. Akun `INACTIVE` → `403`.

### `POST /api/v1/sync/push` — [Tetap]

Mengirim profil anak dan skrining yang belum tersinkronisasi.

**Batas per permintaan:** maks 50 profil dan 100 skrining. Lebih dari itu → `400`; aplikasi memecah menjadi beberapa permintaan.

**Urutan pemrosesan:** semua profil lebih dulu, lalu skrining. Setiap entitas diproses **independen**. Skrining divalidasi mandiri berdasarkan keadaan profil di server (ada, di wilayah kerja Nakes, `ACTIVE`); hasil push profil dalam batch yang sama (termasuk `VERSION_CONFLICT`, `BASE_VERSION_REQUIRED`, atau penolakan lain) tidak otomatis menolak skrining.

Request:

```json
{
  "children": [
    {
      "child_id": "9a1f…",
      "change_id": "b7d2…",
      "base_version": 0,
      "name": "Budi",
      "date_of_birth": "2024-03-15",
      "gender": "MALE",
      "address": "Jl. Melati No. 3"
    }
  ],
  "screenings": [
    {
      "screening_id": "c4e8…",
      "child_id": "9a1f…",
      "age_months": 20,
      "gender": "MALE",
      "height_cm": 78.5,
      "classification": "NORMAL",
      "screened_at": "2026-11-12T03:15:00Z",
      "location_source": "GPS",
      "location": { "latitude": -7.9797, "longitude": 112.6304 }
    },
    {
      "screening_id": "d9a1…",
      "child_id": "9a1f…",
      "age_months": 20,
      "gender": "MALE",
      "height_cm": 78.4,
      "classification": "NORMAL",
      "screened_at": "2026-11-12T03:20:00Z",
      "location_source": "MANUAL",
      "manual_region_code": "3573010001"
    }
  ]
}
```

Aturan field:

| Entitas | Field | Aturan |
| --- | --- | --- |
| children | `child_id`, `change_id` | UUID dari aplikasi. `change_id` baru untuk **setiap** operasi perubahan |
| children | `base_version` | Integer `>= 0` (opsional, `null` eksplisit dinormalkan menjadi `undefined`): versi server terakhir yang diketahui perangkat. `0` = membuat profil baru; `> 0` = memperbarui profil existing dan harus sama dengan `server_version` di server. Kosong/`null` hanya diterima sebagai create klien lama jika `child_id` belum ada (lihat "Pengecualian kompatibilitas"). Negatif/non-integer → `VALIDATION_ERROR`. Tidak ikut `payload_hash` |
| children | `name`, `address` | wajib, string |
| children | `date_of_birth` | `YYYY-MM-DD` |
| screenings | `age_months` | integer 0–60 |
| screenings | `height_cm` | angka > 0 |
| screenings | `location_source=GPS` | `location` wajib; `manual_region_code` harus kosong |
| screenings | `location_source=MANUAL` | `manual_region_code` wajib (harus wilayah kerja Nakes, level `VILLAGE`); `location` harus kosong |

**Tidak dikirim aplikasi dan diabaikan jika ada:** `created_by_user_id`, `updated_by_user_id`, `assigned_region_code`. Server menurunkannya dari token dan akun.

Respons `200`:

```json
{
  "results": {
    "children": [
      {
        "entity_id": "9a1f…",
        "change_id": "b7d2…",
        "receipt_status": "ACCEPTED",
        "processing_status": "NOT_REQUIRED",
        "error_code": null,
        "error_message": null,
        "server_version": 1,
        "server_record": null
      }
    ],
    "screenings": [
      {
        "entity_id": "c4e8…",
        "receipt_status": "ACCEPTED",
        "processing_status": "PENDING",
        "error_code": null,
        "error_message": null
      },
      {
        "entity_id": "d9a1…",
        "receipt_status": "ACCEPTED",
        "processing_status": "NOT_REQUIRED",
        "error_code": null,
        "error_message": null
      }
    ]
  }
}
```

- Urutan hasil sama dengan urutan item pada request. Jika validasi bentuk gagal dan `child_id`/`change_id` tidak tersedia atau bukan string, implementasi saat ini mengembalikan string kosong `""` dengan `receipt_status = "REJECTED"` dan `error_code = "VALIDATION_ERROR"`.
- `change_id`, `server_version`, dan `server_record` hanya ada pada hasil `children`. Ketiganya selalu hadir pada hasil profil; nilai `null` berarti tidak berlaku.
- `server_version`: `ACCEPTED` → versi baru profil; `ALREADY_RECEIVED` → versi hasil operasi yang dulu diterapkan; `VERSION_CONFLICT`, `BASE_VERSION_REQUIRED`, dan `CHILD_INACTIVE` → versi server saat ini; selain itu `null`. Setelah `ACCEPTED`, aplikasi memakai nilai ini sebagai `base_version` edit berikutnya.
- `server_record`: snapshot profil terbaru di server, **wajib** pada `VERSION_CONFLICT` dan `BASE_VERSION_REQUIRED`, juga disertakan pada `CHILD_INACTIVE` sebagai informasi. Bentuknya sama dengan item `sync/pull`: `child_id`, `name`, `date_of_birth`, `gender`, `address`, `record_status`, `server_version`, `updated_at`. Tidak pernah ada untuk `FORBIDDEN_REGION` atau `IDEMPOTENCY_CONFLICT`, dan tidak disimpan di `sync_logs`.
- `ACCEPTED` bukan berarti pemrosesan selesai. Aplikasi memakai `receipt_status` untuk status lokal dan **tidak** mengubah arti `SYNCED` berdasarkan `processing_status`.

Pemetaan hasil profil ke status lokal aplikasi. Aplikasi memeriksa `error_code` **lebih dulu**, baru `receipt_status`:

| `receipt_status` | `error_code` | Status lokal Room | `server_record` |
| --- | --- | --- | --- |
| `ACCEPTED` | — | `SYNCED` | — |
| `ALREADY_RECEIVED` | — | `SYNCED` | — |
| `CONFLICT` | `VERSION_CONFLICT` | `CONFLICT` | wajib |
| `REJECTED` | `BASE_VERSION_REQUIRED` | `CONFLICT` | wajib |
| `CONFLICT` | `IDEMPOTENCY_CONFLICT` | `FAILED` | — |
| `REJECTED` | `CHILD_INACTIVE` | `FAILED` | ada (informasi) |
| `REJECTED` | `FORBIDDEN_REGION`, `CHILD_NOT_FOUND`, `DUPLICATE_CHILD_IN_BATCH`, `VALIDATION_ERROR`, `WORK_REGION_NOT_FOUND`, dan error lain | `FAILED` | — |
| `REJECTED` | `SERVER_ERROR` | dicoba ulang, lihat di bawah | — |

Aturan evaluasi aplikasi, berurutan: (1) `error_code` ∈ {`VERSION_CONFLICT`, `BASE_VERSION_REQUIRED`} → `CONFLICT`; (2) `receipt_status` ∈ {`ACCEPTED`, `ALREADY_RECEIVED`} → `SYNCED`; (3) selain itu → `FAILED`, kecuali `SERVER_ERROR`.

- `CONFLICT` lokal: profil lokal tidak ditimpa; `server_record` disimpan di `pending_server_changes` untuk diselesaikan pengguna. Tidak ada automatic merge. Status `CONFLICT` merupakan status lokal baru di aplikasi.
- `SERVER_ERROR` dianggap sementara. Aplikasi mengulang pengiriman dengan jeda bertahap, maksimal 5 kali (sama dengan kebijakan `5xx`). Setelah percobaan habis aplikasi menetapkan error lokal `RETRY_EXHAUSTED` dan status `FAILED`. `RETRY_EXHAUSTED` dibuat oleh aplikasi dan **tidak pernah** dikirim backend.
- Aplikasi versi lama yang memetakan hanya dengan `receipt_status` (`REJECTED`/`CONFLICT` → `FAILED`) tetap aman: data server tidak tertimpa.
- Status profil dan status skrining terpisah. Hasil profil hanya ditentukan oleh item profil itu sendiri. Kegagalan skrining, termasuk `QUEUE_ENQUEUE_FAILED` (`receipt_status = ACCEPTED`, `processing_status = FAILED`), tidak mengubah profil yang sudah `ACCEPTED`/`SYNCED`, dan tidak membuat skrining itu sendiri `FAILED` di sisi penerimaan.

Aturan penentuan hasil: `docs/domain-rules.md` bagian 1, 1A, 2, 3, dan 5. Pemetaan status skrining tetap berbasis `receipt_status`: `ACCEPTED`/`ALREADY_RECEIVED` → `SYNCED`, `REJECTED`/`CONFLICT` → `FAILED`. Catatan implementasi aktual: pada `CONFLICT` skrining (`screening_id` sama, payload beda), `error_code` saat ini masih `null` (berbeda dengan profil anak yang mengembalikan `IDEMPOTENCY_CONFLICT` atau `VERSION_CONFLICT`).

Untuk profil, aplikasi mencocokkan `change_id` pada hasil dengan `pending_change_id` lokal sebelum memproses `receipt_status`; jika berbeda (profil sudah diedit lagi), hasil diabaikan.

Contoh hasil penolakan:

```json
{
  "entity_id": "c4e8…",
  "receipt_status": "REJECTED",
  "processing_status": "NOT_REQUIRED",
  "error_code": "CHILD_INACTIVE",
  "error_message": "Profil anak tidak aktif; skrining baru tidak dapat diterima"
}
```

Contoh `VERSION_CONFLICT` (versi tidak cocok; `server_record` wajib ada):

```json
{
  "entity_id": "9a1f…",
  "change_id": "e1c3…",
  "receipt_status": "CONFLICT",
  "processing_status": "NOT_REQUIRED",
  "error_code": "VERSION_CONFLICT",
  "error_message": "Versi profil di server berbeda dari base_version",
  "server_version": 4,
  "server_record": {
    "child_id": "9a1f…",
    "name": "Budi",
    "date_of_birth": "2024-03-15",
    "gender": "MALE",
    "address": "Jl. Melati No. 3",
    "record_status": "ACTIVE",
    "server_version": 4,
    "updated_at": "2026-11-12T03:10:00Z"
  }
}
```

Contoh `BASE_VERSION_REQUIRED` (update profil existing tanpa `base_version`; `server_record` wajib ada):

```json
{
  "entity_id": "9a1f…",
  "change_id": "e1c4…",
  "receipt_status": "REJECTED",
  "processing_status": "NOT_REQUIRED",
  "error_code": "BASE_VERSION_REQUIRED",
  "error_message": "base_version wajib untuk memperbarui profil yang sudah ada",
  "server_version": 4,
  "server_record": { "child_id": "9a1f…", "name": "Budi", "date_of_birth": "2024-03-15", "gender": "MALE", "address": "Jl. Melati No. 3", "record_status": "ACTIVE", "server_version": 4, "updated_at": "2026-11-12T03:10:00Z" }
}
```

#### Optimistic Concurrency Control (OCC) profil

- `server_version` adalah integer yang dikelola backend (`children.server_version`, default `1`; migration `20261226110800_add_child_server_version_occ`): profil baru `1`; setiap perubahan berhasil (push Nakes, Admin PATCH, Admin deactivate saat transisi `ACTIVE → INACTIVE`) menaikkannya `1` secara atomik. Update push diterapkan hanya jika `base_version` sama dengan `server_version`; jika tidak, update **ditolak** dan data server tidak berubah. Tidak ada automatic merge.
- `profile_change_operations` mencatat `base_version` (`INTEGER NULL`, `>= 0`) dan `result_version` (`INTEGER NULL`, `>= 1`) untuk operasi yang berhasil diterapkan.
- `base_version = 0` untuk membuat profil baru; `base_version > 0` untuk update. `base_version = 0` pada `child_id` yang sudah ada menghasilkan `VERSION_CONFLICT`.
- `change_id` tetap menjadi kunci idempotensi dan diperiksa lebih dulu: `change_id` sama + payload sama → `ALREADY_RECEIVED` (walaupun `base_version` sudah usang); `change_id` sama + payload beda → `IDEMPOTENCY_CONFLICT`. Dua penyebab ini berbeda dengan `VERSION_CONFLICT` (`child_id` yang sama, profil sudah berubah di server).
- Hasil `CONFLICT`/`REJECTED` tidak dicatat sebagai operasi yang diterapkan, sehingga aplikasi dapat mengirim ulang (dengan `change_id` baru) setelah konflik diselesaikan.
- Nakes tidak boleh mengedit profil `INACTIVE` (`CHILD_INACTIVE`) dan hanya boleh memperbarui profil di wilayah kerjanya (`FORBIDDEN_REGION`, tanpa snapshot).
- Jika `child_id` yang sama muncul lebih dari sekali dalam `children`, **seluruh** kemunculannya ditolak dengan `DUPLICATE_CHILD_IN_BATCH`.

#### Pengecualian kompatibilitas klien lama

Aplikasi versi baru selalu mengirim `base_version = 0` untuk create. Agar aplikasi versi lama (yang belum mengirim `base_version`) tetap dapat membuat profil baru, `base_version` **kosong** diterima **hanya jika `child_id` belum ada** dan diperlakukan sebagai create. Jika `child_id` sudah ada, `base_version` kosong **tidak pernah** menjadi update: hasilnya `REJECTED` / `BASE_VERSION_REQUIRED` beserta `server_record`. Dengan demikian klien tanpa `base_version` tidak dapat melakukan blind update. Pengecualian ini bersifat sementara; batas penghapusannya ditentukan bersama sisi mobile (lihat "Hal yang Masih Terbuka").

#### Kode error entitas

| `error_code` | Status | Keterangan |
| --- | --- | --- |
| `CHILD_INACTIVE` | `REJECTED` | Skrining baru atau edit profil oleh Nakes ditolak karena profil `INACTIVE` (hasil edit profil menyertakan `server_record`) |
| `FORBIDDEN_REGION` | `REJECTED` | Profil berada di luar wilayah kerja Nakes (update profil maupun skrining). Tanpa `server_record` |
| `VERSION_CONFLICT` | `CONFLICT` | `base_version` tidak sama dengan `server_version` (termasuk `0` pada profil existing). Menyertakan `server_record`. Android: `CONFLICT` |
| `BASE_VERSION_REQUIRED` | `REJECTED` | `base_version` kosong pada profil yang sudah ada. Menyertakan `server_record`. Android: `CONFLICT` |
| `IDEMPOTENCY_CONFLICT` | `CONFLICT` | `change_id` sama dengan payload berbeda. Android: `FAILED` |
| `DUPLICATE_CHILD_IN_BATCH` | `REJECTED` | `child_id` yang sama muncul lebih dari sekali dalam `children`; seluruh kemunculan ditolak |
| `CHILD_NOT_FOUND` | `REJECTED` | Profil induk skrining tidak ada di server, atau update profil dengan `base_version > 0` untuk `child_id` yang tidak ada |
| `WORK_REGION_NOT_FOUND` | `REJECTED` | Wilayah kerja Nakes tidak ditemukan di DB (berlaku untuk push profil serta skrining GPS dan MANUAL) |
| `MANUAL_REGION_MISMATCH` | `REJECTED` | Kode wilayah manual tidak ada, bukan level `VILLAGE`, atau bukan wilayah kerja Nakes |
| `VALIDATION_ERROR` | `REJECTED` | Bentuk/nilai field tidak valid (gagal validasi Zod) |
| `SERVER_ERROR` | `REJECTED` | Gagal menyimpan data karena kesalahan server. Sementara: Android mengulang maksimal 5 kali |
| `RETRY_EXHAUSTED` | (hanya di aplikasi) | Dibuat aplikasi setelah 5 percobaan `SERVER_ERROR`/`5xx` gagal; status lokal `FAILED`. Tidak pernah dikirim backend |
| `QUEUE_ENQUEUE_FAILED` | `ACCEPTED` + `processing_status=FAILED` | Gagal memasukkan job resolusi wilayah ke antrean Redis |
| `WORKER_PROCESSING_FAILED` | (pada sync log) | Worker gagal memproses job resolusi wilayah |
| `REGION_UNRESOLVED` | (pada sync log, `processing_status=COMPLETED`) | Titik GPS tidak jatuh di dalam batas wilayah manapun |

> Daftar kode disimpan sebagai konstanta di `src/constants/common.tsx` (`SYNC_ERROR_CODES`).

#### Status HTTP khusus push

| Status | Kondisi | Penanganan aplikasi |
| --- | --- | --- |
| `200` | Diproses; hasil per entitas tersedia | Proses hasil tiap entitas |
| `400` | Struktur salah / batas batch terlampaui | Perbaiki permintaan sebelum kirim ulang |
| `401` | Token tidak ada / kedaluwarsa | Minta autentikasi ulang |
| `403` | Akun nonaktif / tidak berwenang | Hentikan sinkronisasi, tampilkan informasi akses |
| `5xx` | Gangguan backend | Pertahankan data lokal, coba ulang (maks 5 kali, jeda bertahap) |

Jika respons tidak diterima (koneksi putus), aplikasi **tidak** menganggap data tersinkronisasi dan mengirim ulang dengan ID yang sama.

---

### `GET /api/v1/sync/pull` — [Tetap]

Menarik perubahan **profil anak** sesuai wilayah kerja Nakes. Riwayat skrining tidak disertakan.

Query:

| Param | Keterangan |
| --- | --- |
| `cursor` | Opsional. Nilai opak Base64URL JSON `{ updatedAt, childId }` dari `next_cursor` sebelumnya. `updatedAt` harus ISO 8601 ber-offset dengan presisi maks 6 digit pecahan (mikrodetik), dan `childId` harus UUID RFC (`z.uuid()`). Cursor non-kosong yang tidak valid → `400` (`"Cursor tidak valid"`). Tanpa `cursor` / `cursor=""` = full pull dari awal |

Respons `200`:

```json
{
  "data": [
    {
      "child_id": "9a1f…",
      "name": "Budi",
      "date_of_birth": "2024-03-15",
      "gender": "MALE",
      "address": "Jl. Melati No. 3",
      "record_status": "ACTIVE",
      "server_version": 3,
      "updated_at": "2026-11-12T03:10:00Z"
    }
  ],
  "next_cursor": "eyJ1cGRhdGVkQXQiOiIyMDI2LTExLTEyVDAzOjEwOjAwLjEyMzQ1NloiLCJjaGlsZElkIjoiOWExZjAwMDAtMDAwMC00MDAwLTgwMDAtMDAwMDAwMDAwMDAxIn0",
  "has_more": false
}
```

- Mencakup profil baru, profil yang diperbarui, dan perubahan `record_status` (termasuk menjadi `INACTIVE`).
- Hanya profil di wilayah kerja Nakes yang terautentikasi.
- Aplikasi menyimpan `next_cursor` ke `sync_state` **setelah** seluruh data halaman berhasil diterapkan ke Room.
- Setiap item membawa `server_version`. Setiap kenaikan versi ikut memperbarui `updated_at`, sehingga cursor `(updated_at, child_id)` tetap valid. Profil hasil push perangkat sendiri akan muncul lagi dengan versi yang sama; aplikasi membandingkan versi untuk mengabaikannya.
- Pagination: `PULL_LIMIT = 50` (fetch `51` untuk mendeteksi `has_more`), diurutkan `ORDER BY updated_at ASC, child_id ASC`.
- Presisi timestamp cursor: backend membangun `next_cursor` dari kolom PostgreSQL `cursor_updated_at` (`to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`) dan membandingkan `(updated_at, child_id) > (cursor.updatedAt::timestamptz, cursor.childId::uuid)` agar presisi mikrodetik `TIMESTAMPTZ(6)` tidak hilang di JavaScript `Date`. Field `updated_at` di setiap item respons tetap memakai `toISOString()`.
- Cursor lama berpresisi milidetik tetap diterima oleh `pullCursorSchema` selama memenuhi format ISO 8601 ber-offset dan UUID valid.
- Perilaku sisi aplikasi: profil lokal berstatus `PENDING`/`SYNCING`/`FAILED`/`CONFLICT` tidak ditimpa; versi server disimpan di `pending_server_changes`.
- Setelah backend OCC dirilis, aplikasi baru melakukan pull penuh satu kali (reset cursor) agar profil lama memperoleh `server_version`.
- Profil `INACTIVE` tetap ditarik agar riwayat dapat ditinjau; riwayat skrining lokal tidak dihapus.

---

### `GET /api/v1/reference/regions` — [Tetap]

Data referensi wilayah yang relevan dengan wilayah kerja Nakes: wilayah kerja tersebut beserta wilayah induknya. Tanpa geometri.

Query:

| Param | Keterangan |
| --- | --- |
| `version` | Opsional. Versi data wilayah yang dimiliki aplikasi |

Respons `200` jika versi berbeda atau `version` tidak dikirim:

```json
{
  "data": {
    "version": "2026-11-01",
    "regions": [
      { "region_code": "35", "region_name": "Jawa Timur", "region_level": "PROVINCE", "parent_code": null },
      { "region_code": "3573", "region_name": "Kota Malang", "region_level": "REGENCY", "parent_code": "35" },
      { "region_code": "357301", "region_name": "Kedungkandang", "region_level": "DISTRICT", "parent_code": "3573" },
      { "region_code": "3573010001", "region_name": "Buring", "region_level": "VILLAGE", "parent_code": "357301" }
    ]
  },
  "message": "OK",
  "statusCode": 200
}
```

Respons `200` jika `version` sama dengan versi server:

```json
{ "data": { "version": "2026-11-01", "regions": null }, "message": "OK", "statusCode": 200 }
```

- Aplikasi menyimpan `version` ke `sync_state` (kunci `ADMINISTRATIVE_REGIONS`) dan memakainya pada pemeriksaan berikutnya.
- Dipanggil pada login pertama (data master wilayah untuk mode offline, MOB-11).

---

### Urutan sinkronisasi di aplikasi — [Tetap]

1. Kirim profil yang menunggu dan skrining yang memenuhi syarat (`push`).
2. Perbarui status lokal berdasarkan hasil tiap entitas.
3. Tarik perubahan profil (`pull`).
4. Simpan cursor setelah seluruh data hasil tarik berhasil diterapkan ke Room.

---

## 3. Endpoint Publik

Tanpa autentikasi. **Hanya data agregat**; tidak pernah ada identitas anak, koordinat, atau catatan individual (WEB-04b, NFR-SEC-03).

### `GET /api/v1/public/map/aggregation` — [Tetap]

Agregasi skrining per wilayah.

Query:

| Param | Keterangan |
| --- | --- |
| `level` | Wajib. Level wilayah yang diagregasi: `PROVINCE`, `REGENCY`, atau `DISTRICT`. `VILLAGE` tidak diizinkan |

Respons `200`:

```json
{
  "data": [
    {
      "region_code": "35.07",
      "region_name": "Malang",
      "region_level": "REGENCY",
      "parent_code": "35",
      "parent_name": "Jawa Timur",
      "total": 412,
      "classification": {
        "SEVERELY_STUNTED": 31,
        "STUNTED": 54,
        "NORMAL": 281,
        "TALL": 46
      }
    }
  ],
  "message": "OK",
  "statusCode": 200
}
```

- Catatan yang wilayahnya belum/tidak bisa ditentukan tidak ikut dihitung (`region_resolution_status != RESOLVED`).
- Wilayah dengan total di bawah `MIN_AGGREGATION_THRESHOLD` (5) dihilangkan seluruhnya.
- `classification` bernilai `null` jika ada satu atau lebih kategori yang jumlahnya di bawah threshold (suppression untuk privasi). `total` tetap ditampilkan.
- Hanya wilayah yang punya data yang dikembalikan.

---

## 4. Endpoint Admin

Semua memerlukan token Admin. Nakes → `403`.

### Peta dan Dashboard (WEB-03, WEB-04a, WEB-05) — [Usulan]

| Endpoint | Fungsi |
| --- | --- |
| `GET /api/v1/admin/map/screenings` | Daftar/peta skrining individual (paginated) |
| `GET /api/v1/admin/stats/summary` | Ringkasan statistik dashboard |

`GET /admin/stats/summary` — query opsional: `region_code`, `from` (`YYYY-MM-DD`), `to` (`YYYY-MM-DD`).

Respons `200`:

```json
{
  "data": {
    "total_screenings": 117,
    "resolved_screenings": 116,
    "classification": {
      "SEVERELY_STUNTED": 10,
      "STUNTED": 20,
      "NORMAL": 80,
      "TALL": 6
    },
    "total_children": 50,
    "active_children": 48,
    "inactive_children": 2
  },
  "message": "OK",
  "statusCode": 200
}
```

- `total_screenings`: semua screening tanpa filter `region_resolution_status`.
- `resolved_screenings` dan `classification`: hanya screening dengan `region_resolution_status = RESOLVED`.
- `region_code` di-resolve ke semua descendant UUID sebelum filter diterapkan.

### Akun Nakes (WEB-06) — [Usulan]

| Endpoint | Fungsi |
| --- | --- |
| `GET /api/v1/admin/users` | Daftar akun (paginated) |
| `POST /api/v1/admin/users` | Buat akun Nakes |
| `GET /api/v1/admin/users/:id` | Detail akun |
| `PATCH /api/v1/admin/users/:id` | Perbarui data akun / wilayah kerja |
| `PATCH /api/v1/admin/users/:id/status` | Aktifkan / nonaktifkan akun |

`POST /admin/users` request:

```json
{
  "name": "Siti Rahma",
  "email": "nakes@example.com",
  "password": "••••••••",
  "work_region_code": "3573010001"
}
```

- `work_region_code` wajib berlevel `VILLAGE`; divalidasi di backend. Validasi gagal → `422`.
- Akun baru berperan `NAKES` dan berstatus `ACTIVE`.
- `PATCH …/status` request: `{ "account_status": "INACTIVE" }`. Penonaktifan memblokir login dan akses API, data yang pernah dibuat dipertahankan. Tidak ada hapus fisik.
- Respons tidak pernah memuat `password_hash`.

### Profil Anak oleh Admin (WEB-10) — [Usulan]

| Endpoint | Fungsi |
| --- | --- |
| `GET /api/v1/admin/children` | Daftar profil (paginated, filter wilayah/status/search) |
| `GET /api/v1/admin/children/:id` | Detail profil |
| `PATCH /api/v1/admin/children/:id` | Perbarui informasi profil |
| `POST /api/v1/admin/children/:id/deactivate` | Nonaktifkan profil |

`GET /admin/children` — query: `page` (default 1), `limit` (default 10, max 100), `sort` (prefix `-` untuk DESC, default `-updated_at`), `search`, `region_code`, `record_status` (`ACTIVE`/`INACTIVE`).

Respons `200` (paginated format standar). Item data:

```json
{
  "childId": "9a1f…",
  "name": "Budi",
  "dateOfBirth": "2024-03-15T00:00:00.000Z",
  "gender": "MALE",
  "address": "Jl. Melati No. 3",
  "recordStatus": "ACTIVE",
  "serverVersion": 4,
  "assignedRegion": {
    "id": "uuid…",
    "regionCode": "35.07.13.2001",
    "regionName": "Buring",
    "regionLevel": "VILLAGE"
  },
  "createdAt": "2026-11-12T03:10:00Z",
  "updatedAt": "2026-11-12T03:10:00Z"
}
```

- `PATCH` mengubah `name`, `date_of_birth`, `gender`, `address`. Tidak mengubah `assignedRegionId` awal. Setiap `PATCH` yang berhasil menaikkan `serverVersion` 1 (atomik). Admin tidak membawa `base_version`.
- `POST …/deactivate` tidak memerlukan body. Profil nonaktif tidak bisa dipakai untuk skrining baru maupun diedit Nakes; riwayat dipertahankan. Idempotent: deactivate yang berhasil menaikkan `serverVersion` 1 (atomik), pada profil yang sudah `INACTIVE` tidak menaikkan versi.
- Perubahan Admin memperbarui `updated_at` dan menaikkan `server_version` sehingga muncul pada `sync/pull` perangkat Nakes dan membuat push basi menjadi `VERSION_CONFLICT`.

### Log Sinkronisasi (WEB-07) — [Usulan]

`GET /api/v1/admin/sync-logs` — paginated. Query: `page`, `limit`, `sort`, serta filter seperti `receiptStatus[eq]`, `processingStatus[eq]`, `entityType[eq]`, `receivedAt[gte]`, `receivedAt[lte]`.

Item respons:

```json
{
  "sync_log_id": "…",
  "submitted_by": { "user_id": "0f6c…", "name": "Siti Rahma" },
  "entity_type": "SCREENING",
  "request_entity_id": "c4e8…",
  "change_id": null,
  "receipt_status": "ACCEPTED",
  "processing_status": "FAILED",
  "received_at": "2026-11-12T03:30:00Z",
  "processing_started_at": null,
  "processing_completed_at": null,
  "error_code": "QUEUE_ENQUEUE_FAILED",
  "error_message": "Gagal memasukkan pekerjaan ke antrean"
}
```

Log tidak berisi salinan payload maupun data pribadi anak.

---

## 5. Hal yang Masih Terbuka

- Masa berlaku token dan ada/tidaknya refresh token (`/auth/login`).
- Pelayanan batas wilayah (GeoJSON) lewat API atau berkas statis.
- Bentuk rinci `GET /admin/dashboard/summary`.
- Daftar `error_code` [Usulan] perlu dikunci bersama sisi mobile sebelum implementasi sync dimulai.
- Batas waktu/versi minimum aplikasi untuk menghapus pengecualian kompatibilitas `base_version` kosong pada create.

Jika ada yang berubah, perbarui dokumen ini dan `docs/domain-rules.md` secara bersamaan.
