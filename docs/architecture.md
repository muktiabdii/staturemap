# Stature & StatureMap — Arsitektur Backend & Web

Arsitektur berlapis berbasis Next.js App Router, Prisma ORM, dan validasi Zod. Pola kode mengikuti boilerplate PIS, disesuaikan untuk kebutuhan Stature: sinkronisasi offline-first, PostGIS, antrean BullMQ, dan pembatasan akses berbasis peran.

Dokumen ini menjelaskan **cara menulis kode**. Aturan domain (idempotensi, status sync, lokasi, privasi) ada di `docs/domain-rules.md`; kebutuhan produk ada di `PRD.md`.

---

## Daftar Isi

1. [Tech Stack](#tech-stack)
2. [Quick Start](#quick-start)
3. [Struktur Folder](#struktur-folder)
4. [Environment Variables](#environment-variables)
5. [Prisma & Database](#prisma--database)
6. [Pattern: Repository](#pattern-repository)
7. [Pattern: Service](#pattern-service)
8. [Pattern: Validator (Zod)](#pattern-validator-zod)
9. [Pattern: API Route](#pattern-api-route)
10. [API Response Contract](#api-response-contract)
11. [Query & Filter Contract](#query--filter-contract)
12. [Pattern: Antrean & Worker (BullMQ)](#pattern-antrean--worker-bullmq)
13. [Pattern: Query Spasial (PostGIS)](#pattern-query-spasial-postgis)
14. [Pattern: Client Service](#pattern-client-service)
15. [Pattern: Hook (React Query)](#pattern-hook-react-query)
16. [Auth Middleware](#auth-middleware)
17. [Menambah Domain Baru](#menambah-domain-baru)
18. [Scripts](#scripts)
19. [Untuk Agent AI](#untuk-agent-ai)

---

## Tech Stack

| Layer         | Library / Layanan                                      |
| ------------- | ------------------------------------------------------ |
| Framework     | Next.js (App Router) — versi sesuai `package.json`     |
| Database      | PostgreSQL + ekstensi PostGIS                          |
| ORM           | Prisma v6                                              |
| Antrean       | Redis + BullMQ                                         |
| Validasi      | Zod v4                                                 |
| Data Fetching | TanStack React Query v5                                |
| Form          | React Hook Form + @hookform/resolvers                  |
| Auth          | Jose (JWT) + bcryptjs                                  |
| State         | Zustand                                                |
| Notifikasi    | Sonner                                                 |
| Icons         | React Bootstrap Icons                                  |
| CSS Utility   | clsx + tailwind-merge                                  |
| Date          | date-fns                                               |
| Peta (web)    | <!-- TODO: isi library peta yang dipilih (mis. Leaflet / MapLibre) --> |

---

## Quick Start

### 1. Install dependencies

```bash
npm install
```

### 2. Jalankan PostgreSQL+PostGIS dan Redis

```bash
docker compose up -d
```

Contoh `docker-compose.yml` minimal:

```yaml
services:
  db:
    image: postgis/postgis:16-3.4
    environment:
      POSTGRES_USER: user
      POSTGRES_PASSWORD: password
      POSTGRES_DB: staturemap
    ports: ["5432:5432"]
    volumes: ["pgdata:/var/lib/postgresql/data"]
  redis:
    image: redis:7
    ports: ["6379:6379"]
volumes:
  pgdata:
```

### 3. Buat file environment

```bash
cp .env.example .env
```

### 4. Generate Prisma Client

```bash
npx prisma generate
```

> **Wajib dijalankan setiap kali `schema.prisma` berubah.** Tidak membutuhkan koneksi database.

### 5. Buat tabel di database

```bash
npm run db:migrate
```

> Migrasi pertama harus memuat `CREATE EXTENSION IF NOT EXISTS postgis;` (migrasi SQL manual, lihat bagian Prisma & Database). Jangan memakai `db:push` untuk project ini karena indeks GiST dan ekstensi tidak ikut terbuat.

### 6. Jalankan development server dan worker

```bash
npm run dev      # Next.js
npm run worker   # BullMQ worker (proses terpisah)
```

### 7. Prisma Studio (opsional)

```bash
npm run db:studio
```

---

## Struktur Folder

```
stature-backend/                  ← nama repo menyesuaikan
├── prisma/
│   ├── schema.prisma             ← definisi model database
│   ├── migrations/               ← migration SQL (termasuk migrasi manual PostGIS)
│   └── seeds/                    ← seed data (akun Admin awal, import wilayah)
│
├── src/
│   ├── app/
│   │   ├── api/v1/               ← API routes (server-side), prefiks /api/v1
│   │   │   ├── auth/login/route.ts
│   │   │   ├── sync/push/route.ts
│   │   │   ├── sync/pull/route.ts
│   │   │   ├── reference/regions/route.ts
│   │   │   ├── admin/…           ← endpoint Admin (peta detail, akun Nakes, profil, log)
│   │   │   └── public/…          ← endpoint publik (agregat saja)
│   │   ├── (public)/             ← halaman peta publik StatureMap
│   │   ├── hq-admin/             ← halaman dashboard Admin StatureMap
│   │   └── layout.tsx
│   │
│   ├── server/                   ← pure server-side code
│   │   ├── repositories/
│   │   │   ├── base.repository.ts
│   │   │   ├── spatial.repository.ts   ← SATU-SATUNYA tempat $queryRaw spasial
│   │   │   ├── index.ts
│   │   │   ├── user/user.repository.ts
│   │   │   ├── child/child.repository.ts
│   │   │   ├── screening/screening.repository.ts
│   │   │   ├── region/region.repository.ts
│   │   │   └── sync/sync-log.repository.ts
│   │   ├── services/
│   │   │   ├── index.ts
│   │   │   ├── auth/auth.service.ts
│   │   │   ├── user/user.service.ts
│   │   │   ├── child/child.service.ts
│   │   │   ├── sync/sync.service.ts
│   │   │   ├── sync/pull.service.ts
│   │   │   ├── region/region.service.ts
│   │   │   └── map/map.service.ts      ← peta Admin & agregat publik
│   │   ├── validators/
│   │   │   ├── index.ts
│   │   │   ├── auth.validator.ts
│   │   │   ├── sync.validator.ts
│   │   │   └── user.validator.ts
│   │   ├── queues/               ← definisi Queue BullMQ (producer)
│   │   │   └── region-resolution.queue.ts
│   │   └── workers/              ← Worker BullMQ (proses terpisah)
│   │       ├── index.ts          ← entry point `npm run worker`
│   │       └── region-resolution.worker.ts
│   │
│   ├── services/                 ← client-side API caller
│   ├── hooks/                    ← React Query hooks
│   ├── types/                    ← TypeScript types (rawan conflict)
│   ├── lib/
│   │   ├── prisma.ts             ← Prisma singleton
│   │   ├── redis.ts              ← koneksi Redis (ioredis) untuk BullMQ
│   │   ├── api-middleware.ts     ← jwtAuth / role
│   │   ├── api-utils.ts          ← response helpers + query parsers
│   │   ├── api-client.ts         ← fetch wrapper (Bearer token)
│   │   ├── auth-utils.ts         ← JWT sign/verify (jose)
│   │   └── utils.ts              ← cn(), formatDate(), hashPayload(), dll.
│   │
│   ├── constants/                ← konstanta (role, status, error code) — rawan conflict
│   ├── context/
│   ├── components/
│   │   ├── ui/                   ← reusable UI components
│   │   └── providers.tsx         ← QueryClientProvider + Toaster
│   │
│   └── middleware.ts             ← Next.js middleware (route guard halaman)
│
├── docs/
│   ├── architecture.md           ← file ini
│   ├── domain-rules.md
│   └── api-contratct.md          ← ejaan file aktual, jangan diubah namanya
├── PRD.md
├── AGENTS.md
├── docker-compose.yml
├── .env.example
└── package.json
```

> Struktur di atas adalah usulan awal; nama folder/endpoint boleh disesuaikan selama urutan layer tetap dijaga.

---

## Environment Variables

```env
# Database (PostgreSQL + PostGIS)
DATABASE_URL="postgresql://user:password@localhost:5432/staturemap"

# Redis (BullMQ)
REDIS_URL="redis://localhost:6379"

# JWT
JWT_SECRET="minimum-32-karakter-acak-dan-aman"
# TODO: tambahkan masa berlaku token (mis. JWT_EXPIRES_IN) setelah diputuskan

# App
NODE_ENV="development"
NEXT_PUBLIC_APP_URL="http://localhost:3000"
```

---

## Prisma & Database

### Konvensi

- ID entitas memakai **UUID** (`@db.Uuid`), bukan cuid. `child_id`, `screening_id`, dan `change_id` dibuat oleh aplikasi mobile; server menerima apa adanya (setelah validasi format UUID).
- Nama tabel dan kolom di database **snake_case** (`@@map`, `@map`), field Prisma **camelCase**.
- **Tidak ada `deletedAt`.** Penonaktifan lewat `record_status` (profil) dan `account_status` (akun). Foreign key memakai `onDelete: Restrict`.
- Tipe geometry memakai `Unsupported(...)`. Ekstensi PostGIS dan indeks GiST dibuat lewat **migrasi SQL manual**.

### Contoh Schema

```prisma
generator client {
  provider        = "prisma-client-js"
  previewFeatures = ["postgresqlExtensions"] // opsional, jika ingin mendeklarasikan ekstensi
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

model Child {
  childId          String       @id @map("child_id") @db.Uuid
  name             String       @db.VarChar(255)
  dateOfBirth      DateTime     @map("date_of_birth") @db.Date
  gender           Gender
  address          String       @db.Text
  assignedRegionId String?      @map("assigned_region_id") @db.Uuid
  createdByUserId  String       @map("created_by_user_id") @db.Uuid
  updatedByUserId  String?      @map("updated_by_user_id") @db.Uuid
  recordStatus     RecordStatus @default(ACTIVE) @map("record_status")
  serverVersion    Int          @default(1) @map("server_version")
  createdAt        DateTime     @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt        DateTime     @updatedAt @map("updated_at") @db.Timestamptz(6)

  assignedRegion          AdministrativeRegion?    @relation(fields: [assignedRegionId], references: [id], onDelete: Restrict)
  createdBy               User                     @relation("ChildCreatedBy", fields: [createdByUserId], references: [userId], onDelete: Restrict)
  updatedBy               User?                    @relation("ChildUpdatedBy", fields: [updatedByUserId], references: [userId], onDelete: Restrict)
  screenings              Screening[]
  syncLogs                SyncLog[]
  profileChangeOperations ProfileChangeOperation[]

  @@index([assignedRegionId, recordStatus])
  @@index([assignedRegionId, updatedAt, childId])
  @@map("children")
}

model ProfileChangeOperation {
  changeId          String   @id @map("change_id") @db.Uuid
  childId           String   @map("child_id") @db.Uuid
  submittedByUserId String   @map("submitted_by_user_id") @db.Uuid
  payloadHash       String   @map("payload_hash") @db.VarChar(255)
  baseVersion       Int?     @map("base_version")
  resultVersion     Int?     @map("result_version")
  appliedAt         DateTime @default(now()) @map("applied_at") @db.Timestamptz(6)

  child       Child @relation(fields: [childId], references: [childId], onDelete: Restrict)
  submittedBy User  @relation(fields: [submittedByUserId], references: [userId], onDelete: Restrict)

  @@index([childId])
  @@index([submittedByUserId])
  @@map("profile_change_operations")
}

model Screening {
  id                     String   @id @map("screening_id") @db.Uuid
  childId                String   @map("child_id") @db.Uuid
  createdByUserId        String   @map("created_by_user_id") @db.Uuid
  ageMonths              Int      @map("age_months")
  gender                 String
  heightCm               Decimal  @map("height_cm")
  classification         String   // SEVERELY_STUNTED | STUNTED | NORMAL | TALL
  screenedAt             DateTime @map("screened_at") @db.Timestamptz
  locationSource         String   @map("location_source") // GPS | MANUAL
  location               Unsupported("geometry(Point, 4326)")?
  manualRegionCode       String?  @map("manual_region_code")
  resolvedRegionCode     String?  @map("resolved_region_code")
  regionResolutionStatus String   @map("region_resolution_status") // PENDING | RESOLVED | UNRESOLVED | FAILED

  child Child @relation(fields: [childId], references: [id], onDelete: Restrict)

  @@index([childId, screenedAt])
  @@index([resolvedRegionCode, screenedAt])
  @@index([classification])
  @@map("screenings")
}

// User, AdministrativeRegion, SyncLog, ProfileChangeOperation:
// ikuti struktur kolom pada rancangan data (lihat docs/domain-rules.md dan PRD.md).
```

> Karena `location` bertipe `Unsupported`, kolom ini **tidak bisa** dibaca/ditulis lewat Prisma Client biasa. Penulisan dan pembacaannya lewat `$queryRaw`/`$executeRaw` di repository (lihat bagian Query Spasial).

### Migration OCC (`20261226110800_add_child_server_version_occ`)

Migrasi SQL manual untuk Optimistic Concurrency Control pada profil anak:

- `children.server_version`: `INTEGER NOT NULL DEFAULT 1` dengan constraint `children_server_version_check` (`CHECK ("server_version" >= 1)`).
- `profile_change_operations.base_version`: `INTEGER NULL` dengan constraint `profile_change_operations_base_version_check` (`CHECK ("base_version" IS NULL OR "base_version" >= 0)`).
- `profile_change_operations.result_version`: `INTEGER NULL` dengan constraint `profile_change_operations_result_version_check` (`CHECK ("result_version" IS NULL OR "result_version" >= 1)`).
- Kolom `updated_at` data lama tidak diubah saat migrasi; baris existing otomatis mendapat `server_version = 1` dan baris `profile_change_operations` lama tetap `NULL`.

### Migrasi manual PostGIS

Buat migrasi kosong lalu isi SQL:

```bash
npx prisma migrate dev --create-only --name enable_postgis
```

```sql
CREATE EXTENSION IF NOT EXISTS postgis;
-- (setelah tabel terbentuk, di migrasi berikutnya)
CREATE INDEX IF NOT EXISTS idx_regions_boundary ON administrative_regions USING GIST (boundary);
CREATE INDEX IF NOT EXISTS idx_screenings_location ON screenings USING GIST (location);
```

### Alur kerja database

```
Edit schema.prisma
      ↓
npx prisma generate       ← update TypeScript types
      ↓
npm run db:migrate        ← buat + apply migration
      ↓ (jika perlu ekstensi/indeks spasial)
migrate --create-only     ← tulis SQL manual, lalu apply
```

### Prisma Singleton (`src/lib/prisma.ts`)

```typescript
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log:
      process.env.NODE_ENV === "development"
        ? ["query", "error", "warn"]
        : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
```

> Jangan membuat instance `PrismaClient` baru di tempat lain (worker juga memakai singleton ini).

---

## Pattern: Repository

Repository adalah lapisan akses database. Semua query Prisma ada di sini. **Satu-satunya pengecualian** adalah query spasial raw di `SpatialRepository`.

### BaseRepository (`src/server/repositories/base.repository.ts`)

| Method                          | Keterangan                                                   |
| ------------------------------- | ------------------------------------------------------------ |
| `findMany(options)`             | List dengan pagination, sort, filter                         |
| `findAll(options)`              | Ambil semua (tanpa pagination)                               |
| `findById(id)`                  | Ambil satu berdasarkan ID                                    |
| `findFirst(where)`              | Ambil record pertama yang cocok                              |
| `create(data)`                  | Buat record baru                                             |
| `update(id, data)`              | Update record                                                |
| `count(where)`                  | Hitung record                                                |
| `upsert(where, create, update)` | Create or update                                             |

> **Penyesuaian dari boilerplate:** hapus `softDelete` dan jangan menambahkan filter `deletedAt` di mana pun. Method `delete` (hard delete) tidak dipakai untuk entitas domain (akun, profil, skrining).

### Membuat Repository baru

```typescript
// src/server/repositories/child/child.repository.ts
import { BaseRepository } from "@/server/repositories/base.repository";
import type { Child } from "@prisma/client";

export class ChildRepository extends BaseRepository<Child> {
  protected modelName = "child"; // nama model Prisma (camelCase)

  async findActiveByRegion(regionCode: string, page: number, limit: number) {
    return this.findMany({
      page,
      limit,
      where: { assignedRegionCode: regionCode, recordStatus: "ACTIVE" },
    });
  }
}
```

### Operasi atomik & OCC (`ChildRepository`)

Operasi yang harus atomik ditulis sebagai method repository dengan `prisma.$transaction`. **Jangan** melakukan panggilan jaringan (termasuk enqueue ke Redis) di dalam transaksi.

Implementasi aktual `ChildRepository` (`src/server/repositories/child/child.repository.ts`):

- **Blokir mutator generik**: `update()`, `upsert()`, dan `delete()` bawaan `BaseRepository` di-override agar melempar error, sehingga tidak ada jalur yang mengubah `Child` tanpa menaikkan `serverVersion`.
- **`applyChange(input)`** (aturan lengkap: `docs/domain-rules.md` bagian 1 & 1A):
  1. Early idempotency check (`resolveIdempotency`) di luar transaksi berdasarkan `changeId` + `payloadHash`. Sama → `ALREADY_RECEIVED` dengan `resultVersion` tersimpan (fallback ke `child.serverVersion` jika `NULL`); beda → `CONFLICT` / `IDEMPOTENCY_CONFLICT`.
  2. Di dalam `prisma.$transaction`:
     - Jika anak belum ada dan `baseVersion > 0` → `REJECTED` / `CHILD_NOT_FOUND`.
     - Jika anak belum ada dan `baseVersion` `0` atau `null` → `tx.child.createMany({ skipDuplicates: true })` dengan `serverVersion: 1`, lalu `tx.profileChangeOperation.create` (`baseVersion: 0`, `resultVersion: 1`).
     - Jika anak sudah ada dan `baseVersion > 0` → `tx.child.updateMany` bersyarat (`childId`, `assignedRegionId`, `recordStatus: ACTIVE`, `serverVersion: baseVersion`) dengan `serverVersion: { increment: 1 }` dan `updatedAt: new Date()` eksplisit. Jika `count === 1`, catat `ProfileChangeOperation` (`baseVersion`, `resultVersion = baseVersion + 1`).
     - Jika write memengaruhi `0` baris (atau `baseVersion` `null`/`0` pada anak existing) → `classify()` membaca ulang secara berurutan: `change_id` (mencegah retry konkuren menjadi `VERSION_CONFLICT`) → keberadaan → wilayah (`FORBIDDEN_REGION`, tanpa snapshot) → `INACTIVE` (`CHILD_INACTIVE`, dengan snapshot) → `baseVersion === null` (`BASE_VERSION_REQUIRED`, dengan snapshot) → `baseVersion !== serverVersion` (`VERSION_CONFLICT`, dengan snapshot).
  3. Penanganan `P2002` (`parseUniqueViolation`) memeriksa `meta.modelName` (bila ada) dan kecocokan persis single-column PK/constraint (`change_id`/`changeid`/`profile_change_operations_pkey` vs `child_id`/`childid`/`children_pkey`). Target komposit atau tidak dikenal dilempar ulang.
- **`updateByAdmin`**: satu statement `update` dengan `serverVersion: { increment: 1 }` (`updatedAt` otomatis via Prisma `@updatedAt`). Admin tetap boleh memperbarui profil `INACTIVE`.
- **`deactivateByAdmin`**: `prisma.child.updateMany` bersyarat `recordStatus: ACTIVE` dengan `serverVersion: { increment: 1 }` dan `updatedAt: new Date()` eksplisit, lalu baca ulang. Transisi `ACTIVE → INACTIVE` menaikkan versi tepat sekali; profil yang sudah `INACTIVE` bersifat idempoten tanpa kenaikan versi.
- **`findForPull`**: parameterized `prisma.$queryRaw` yang mengembalikan `ChildPullRow` (`{ item, cursorUpdatedAt }`). Kolom `cursor_updated_at` diformat PostgreSQL via `to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')` untuk menjaga presisi mikrodetik `TIMESTAMPTZ(6)`, dan filter memakai `${cursor.updatedAt}::timestamptz`. `item.updated_at` tetap `toISOString()`.
- **`findChildForValidation`**: mengembalikan `childId`, `recordStatus`, dan `assignedRegionId`.
- **`findSnapshot`**: mengembalikan `ChildServerRecord` (bentuk sama dengan `ChildPullItem`).
- **Seed** (`prisma/seeds/index.ts`): `prisma.child.upsert` menyetel `serverVersion: 1` pada `create` dan `serverVersion: { increment: 1 }` pada `update`.

> `isUniqueViolation` mengecek `PrismaClientKnownRequestError` dengan `code === "P2002"` di `src/lib/utils.ts`.

### Daftarkan di index

```typescript
// src/server/repositories/index.ts
export { UserRepository } from "./user/user.repository";
export { ChildRepository } from "./child/child.repository";
export { ScreeningRepository } from "./screening/screening.repository";
export { RegionRepository } from "./region/region.repository";
export { SyncLogRepository } from "./sync/sync-log.repository";
export { SpatialRepository } from "./spatial.repository";
```

---

## Pattern: Service

Service berisi **business logic**: memanggil repository, mengambil keputusan berdasarkan aturan domain, dan mengembalikan hasil. Semua method adalah `static`.

Prinsip khusus project ini:

- Identitas pengguna dan wilayah **selalu dari token/akun**, bukan dari payload.
- Pembatasan akses (wilayah kerja Nakes, peran Admin) diterapkan di service saat data diambil.
- Untuk sync, kegagalan per entitas dikembalikan sebagai **hasil** (`REJECTED`/`CONFLICT` + `error_code`), tidak dilempar sebagai exception.

### Implementasi aktual (`SyncService` & `PullService`)

- **`SyncService.processChildren`** (`src/server/services/sync/sync.service.ts`):
  - Melakukan pra-pass validasi bentuk (`pushChildSchema.safeParse`) dan menghitung frekuensi `child_id.toLowerCase()` hanya di antara item valid bentuk.
  - Item tidak valid → `REJECTED` / `VALIDATION_ERROR` (`entity_id`/`change_id` berupa string kosong `""` bila tidak tersedia/bukan string).
  - Jika `child_id` muncul lebih dari sekali → **seluruh** kemunculannya ditolak `REJECTED` / `DUPLICATE_CHILD_IN_BATCH` tanpa diteruskan ke repository.
  - Item valid dengan `child_id` unik diproses paralel (`Promise.all`), dengan urutan hasil tetap sama dengan urutan request.
  - `payloadHash` dihitung dari `{ child_id, name, date_of_birth, gender, address }` (**tanpa** `change_id` dan **tanpa** `base_version`).
  - `mapApplyChangeResult` memastikan `VERSION_CONFLICT` dan `BASE_VERSION_REQUIRED` selalu membawa `server_record` (jika tidak ada → `REJECTED` / `SERVER_ERROR`), serta `FORBIDDEN_REGION` tidak pernah membawa snapshot.
  - `writeChildLog` hanya menulis metadata sinkronisasi (tidak pernah menyimpan `server_record` atau data pribadi anak).
- **`SyncService.processScreenings`**:
  - Divalidasi **independen** dari hasil push profil (tanpa `rejectedChildIds`).
  - Setelah idempotency check `screening_id`, urutan validasi adalah `workRegion` (`WORK_REGION_NOT_FOUND`, berlaku untuk GPS dan MANUAL) → keberadaan anak (`CHILD_NOT_FOUND`) → wilayah anak (`FORBIDDEN_REGION`) → status anak (`CHILD_INACTIVE`).
  - Kegagalan enqueue GPS hanya mengubah item skrining tersebut (`receipt_status = ACCEPTED`, `processing_status = FAILED`, `error_code = QUEUE_ENQUEUE_FAILED`), tidak memengaruhi hasil profil.
- **`PullService`** (`src/server/services/sync/pull.service.ts`):
  - `PULL_LIMIT = 50` (fetch `PULL_LIMIT + 1` untuk menentukan `has_more`).
  - `decodeCursor` mendekode Base64URL JSON lalu memvalidasi dengan `pullCursorSchema` (mengembalikan `null` jika tidak valid).
  - `encodeCursor` menyimpan `{ updatedAt: lastRow.cursorUpdatedAt, childId: lastRow.item.child_id }` menggunakan string timestamp mikrodetik dari PostgreSQL.

### Daftarkan di index

```typescript
// src/server/services/index.ts
export { AuthService } from "./auth/auth.service";
export { UserService } from "./user/user.service";
export { ChildService } from "./child/child.service";
export { SyncService } from "./sync/sync.service";
export { PullService } from "./sync/pull.service";
export { RegionService } from "./region/region.service";
export { MapService } from "./map/map.service";
```

---

## Pattern: Validator (Zod)

Validator hanya memeriksa **bentuk dan format** input sebelum masuk ke service. Aturan bisnis (status profil, kecocokan wilayah, idempotensi) ada di service.

```typescript
// src/server/validators/sync.validator.ts
import { z } from "zod/v4"; // ← selalu gunakan "zod/v4"

export const pushChildSchema = z.object({
  child_id: z.uuid({ error: "child_id harus berupa UUID" }),
  change_id: z.uuid({ error: "change_id harus berupa UUID" }),
  base_version: z
    .number({ error: "base_version harus berupa angka" })
    .int({ error: "base_version harus bilangan bulat" })
    .min(0, { error: "base_version minimal 0" })
    .nullish()
    .transform((v) => v ?? undefined),
  name: z.string().min(1, { error: "Nama wajib diisi" }).max(255),
  date_of_birth: z.iso.date({ error: "Format tanggal tidak valid (YYYY-MM-DD)" }),
  gender: z.enum(["MALE", "FEMALE"], { error: "Gender harus MALE atau FEMALE" }),
  address: z.string().min(1, { error: "Alamat wajib diisi" }),
});

// Cursor pull internal: ISO 8601 ber-offset maks mikrodetik + UUID
export const pullCursorSchema = z.object({
  updatedAt: z.iso
    .datetime({ offset: true, error: "Format timestamp cursor tidak valid" })
    .refine((val) => !/\.\d{7,}/.test(val), {
      error: "Presisi timestamp cursor maksimal mikrodetik",
    }),
  childId: z.uuid({ error: "childId cursor harus berupa UUID" }),
});

export const pushScreeningSchema = z.object({
  screening_id: z.uuid(),
  child_id: z.uuid(),
  age_months: z.number().int().min(0).max(60),
  gender: z.enum(["MALE", "FEMALE"]),
  height_cm: z.number().positive(),
  classification: z.enum(["SEVERELY_STUNTED", "STUNTED", "NORMAL", "TALL"]),
  screened_at: z.iso.datetime(),
  location_source: z.enum(["GPS", "MANUAL"]),
  location: z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }).optional(),
  manual_region_code: z.string().optional(),
});

// Batch limit: 50 children, 100 screenings (violation → 400)
export const pushSyncSchema = z.object({
  children: z.array(z.unknown()).max(50).default([]),
  screenings: z.array(z.unknown()).max(100).default([]),
});

export type PushChildInput = z.infer<typeof pushChildSchema>;
export type PushScreeningInput = z.infer<typeof pushScreeningSchema>;
```

> Pada sync, item di dalam array divalidasi **satu per satu** di service/route (`pushChildSchema.safeParse(item)`), sehingga satu item tidak valid hanya menghasilkan `REJECTED` untuk item itu. Skema batch hanya memeriksa struktur dan batas jumlah.
>
> Kombinasi `location_source` dengan `location`/`manual_region_code` (GPS → location wajib, manual_region_code harus kosong; MANUAL → sebaliknya) boleh divalidasi dengan `.refine()`; kesesuaian wilayah manual dengan wilayah kerja tetap di service.

```typescript
// src/server/validators/index.ts — daftarkan di sini
export * from "./auth.validator";
export * from "./sync.validator";
export * from "./user.validator";
```

> **Ingat:** `import { z } from "zod/v4"`, bukan `from "zod"`.

---

## Pattern: API Route

API Route adalah entry point server. Dia **hanya** bertugas: parse input → validasi → panggil service → kembalikan response.

### Helper Response (`src/lib/api-utils.ts`)

| Fungsi                                          | Kapan dipakai                                              |
| ----------------------------------------------- | ---------------------------------------------------------- |
| `apiResponse(data, message, statusCode)`        | Response sukses single item                                |
| `paginatedResponse(data, total, page, perPage)` | Response list dengan pagination                            |
| `errorResponse(message, statusCode, errors?)`   | Response error                                             |
| `parseQueryParams(req)`                         | Parse `page`, `limit`, `sort`, `search`, `filter` dari URL |

Semua request ke route handler API yang terdaftar dicatat melalui wrapper terpusat
di `src/lib/request-logging.ts`.
Log memuat request ID, method, path tanpa query string, status HTTP, dan durasi;
body, token, serta data pribadi tidak dicatat. Status 4xx dicatat sebagai warning,
sedangkan status 5xx atau exception dicatat sebagai error. Aturan ini selaras
dengan NFR-SEC-03.

### Contoh API Route biasa (Admin: daftar akun Nakes)

```typescript
// src/app/api/v1/admin/users/route.ts
import { NextRequest } from "next/server";
import { UserService } from "@/server/services";
import { paginatedResponse, errorResponse, parseQueryParams } from "@/lib/api-utils";
import { role, ADMIN_ROLES } from "@/lib/api-middleware";

// GET /api/v1/admin/users — hanya Admin
export const GET = role(ADMIN_ROLES, async (req: NextRequest) => {
  try {
    const { page, limit, sort, search } = parseQueryParams(req);
    const searchStr = typeof search === "string" ? search : search?.value;

    const result = await UserService.getAll({ page, limit, sort, search: searchStr });
    return paginatedResponse(result.data, result.total, result.page, result.limit);
  } catch (err) {
    console.error("[GET /api/v1/admin/users]", err);
    return errorResponse("Gagal mengambil data", 500);
  }
});
```

### Contoh API Route sync (pengecualian format)

Endpoint sync mengembalikan **hasil per entitas** dengan HTTP `200`, bukan format `apiResponse` biasa. Kontrak lengkap ada di `docs/domain-rules.md` bagian 8 dan `docs/api-contratct.md`.

```typescript
// src/app/api/v1/sync/push/route.ts
import { NextRequest, NextResponse } from "next/server";
import { role, NAKES_ROLES } from "@/src/lib/api-middleware";
import { errorResponse } from "@/src/lib/api-utils";
import { pushSyncSchema } from "@/src/server/validators";
import { SyncService } from "@/src/server/services";
import type { AuthUser } from "@/src/lib/api-middleware";

export const POST = role(NAKES_ROLES, async (req: NextRequest, _ctx, authUser: AuthUser) => {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse("Body permintaan tidak valid", 400);
  }

  const parsed = pushSyncSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return errorResponse(issue?.message ?? "Struktur permintaan tidak valid", 400);
  }

  const { children, screenings } = parsed.data;
  const childResults = await SyncService.processChildren(authUser, children);
  const screeningResults = await SyncService.processScreenings(authUser, screenings);

  return NextResponse.json(
    { results: { children: childResults, screenings: screeningResults } },
    { status: 200 }
  );
});
```

> Pengecualian `NextResponse.json()` langsung hanya untuk endpoint sync. Rancangan bentuk body (`results` / `data`) mengikuti `docs/api-contratct.md`.

---

## API Response Contract

Semua API route **non-sync** menggunakan helper dari `src/lib/api-utils.ts`. Frontend harus menggunakan struktur ini secara konsisten.

### Success — Single Item

```json
{
  "data": { "id": "…", "name": "…" },
  "message": "OK",
  "statusCode": 200
}
```

```typescript
return apiResponse(user, "Akun berhasil dibuat", 201);
```

### Success — Paginated List

```json
{
  "data": [{ "id": "…" }],
  "page": 1,
  "total": 42,
  "perPage": 10,
  "lastPage": 5,
  "nextPage": 2,
  "previousPage": null,
  "statusCode": 200,
  "message": "OK"
}
```

### Error — General

```json
{ "message": "Data tidak ditemukan", "statusCode": 404 }
```

### Error — Validation (422)

```json
{
  "message": "Validasi gagal",
  "statusCode": 422,
  "errors": [
    { "rule": "too_small", "field": "name", "message": "Nama wajib diisi" }
  ]
}
```

```typescript
// Di route.ts — selalu format Zod issues seperti ini
if (!parsed.success) {
  const errors = parsed.error.issues.map((issue) => ({
    rule: issue.code,
    field: issue.path.join("."),
    message: issue.message,
  }));
  return errorResponse("Validasi gagal", 422, errors);
}
```

### Status HTTP yang dipakai

| Status | Kapan                                                           |
| ------ | --------------------------------------------------------------- |
| `200`  | Sukses (termasuk sync push: hasil per entitas)                  |
| `201`  | Resource dibuat                                                 |
| `400`  | Struktur permintaan salah / batas batch terlampaui              |
| `401`  | Token tidak ada, tidak valid, atau kedaluwarsa                  |
| `403`  | Akun `INACTIVE` atau tidak berwenang (peran/wilayah)            |
| `404`  | Data tidak ditemukan                                            |
| `422`  | Validasi Zod gagal (endpoint non-sync)                          |
| `5xx`  | Gangguan server                                                 |

### TypeScript Types (Frontend)

Di `src/types/api.ts`:

```typescript
type PaginatedResponse<T> = {
  data: T[];
  page: number;
  total: number;
  perPage: number;
  lastPage: number;
  nextPage: number | null;
  previousPage: number | null;
  statusCode: number;
  message: string;
};

type ApiSingleResponse<T> = {
  data: T;
  statusCode: number;
  message: string;
};

type ApiValidationError = {
  statusCode: number;
  message: string;
  errors: { rule: string; field: string; message: string }[];
};
```

---

## Query & Filter Contract

Semua query URL params diparse oleh `parseQueryParams()` dari `src/lib/api-utils.ts`.

### Params yang Didukung

| Parameter        | Format                   | Default               |
| ---------------- | ------------------------ | --------------------- |
| Pagination       | `?page=2&limit=20`       | page=1, limit=10      |
| Sort ASC         | `?sort=name`             | `createdAt DESC`      |
| Sort DESC        | `?sort=-createdAt`       | Prefix `-` untuk DESC |
| Search           | `?search=keyword`        | —                     |
| Search per field | `?search[email]=keyword` | —                     |
| Filter           | `?field[operator]=value` | —                     |

### Filter Operators

| Operator     | SQL               | Contoh URL                         |
| ------------ | ----------------- | ---------------------------------- |
| `[eq]`       | `= value`         | `?classification[eq]=STUNTED`      |
| `[ne]`       | `!= value`        | `?recordStatus[ne]=INACTIVE`       |
| `[gt]`       | `> value`         | `?screenedAt[gt]=2026-01-01`       |
| `[gte]`      | `>= value`        | `?screenedAt[gte]=2026-01-01`      |
| `[lt]`       | `< value`         | `?ageMonths[lt]=24`                |
| `[lte]`      | `<= value`        | `?screenedAt[lte]=2026-12-31`      |
| `[contains]` | `ILIKE '%value%'` | `?name[contains]=budi`             |
| `[in]`       | `IN (v1, v2)`     | `?resolvedRegionCode[in]=a,b`      |

Filter wilayah administratif dan rentang tanggal untuk StatureMap (WEB-05) dibangun dari operator di atas (`[eq]`/`[in]` untuk wilayah, `[gte]`/`[lte]` untuk tanggal).

> Untuk endpoint publik, whitelist field yang boleh difilter. Jangan membuka filter pada field sensitif (identitas/koordinat).

### Contoh di Route

```typescript
// GET /api/v1/admin/screenings?page=1&limit=10&classification[eq]=STUNTED&screenedAt[gte]=2026-01-01
const { page, limit, sort, search, filter } = parseQueryParams(req);

const sortObj = parseSortParam(sort);
const filterObj = parseFilterConditions(filter);
const searchObj = buildSearchCondition(
  typeof search === "string" ? search : search?.value,
  ["child.name"], // fields yang disearch
);

const where = { ...filterObj, ...(searchObj ?? {}) };
const result = await screeningRepo.findMany({ page, limit, sort: sortObj, where });
return paginatedResponse(result.data, result.total, result.page, result.limit);
```

### Contoh di Client Service

```typescript
const data = await api.get("/api/v1/admin/screenings", {
  page: 1,
  limit: 10,
  sort: "-screenedAt",
  filter: {
    classification: { eq: "STUNTED" },
    screenedAt: { gte: "2026-01-01" },
  },
});
```

---

## Pattern: Antrean & Worker (BullMQ)

Resolusi wilayah untuk skrining GPS berjalan **asinkron**. Backend hanya menerima dan mengantre; worker menentukan wilayah. Aturan lengkap (status, error code, urutan commit → enqueue → tulis log) ada di `docs/domain-rules.md` bagian 6.

### Koneksi Redis (`src/lib/redis.ts`)

Dua koneksi terpisah dipakai untuk menghindari request API hang ketika Redis tidak tersedia:

- `redisQueue` — dipakai Queue (producer dari API route). `maxRetriesPerRequest: 0` agar enqueue langsung gagal dan catch block bisa menanganinya.
- `redisWorker` — dipakai Worker. `maxRetriesPerRequest: null` sesuai requirement BullMQ agar worker tidak mati saat Redis sementara tidak tersedia.

```typescript
import Redis from "ioredis";

function createRedisClient(opts: { forWorker: boolean }): Redis {
  const url = process.env.REDIS_URL || "redis://localhost:6379";
  return new Redis(url, {
    maxRetriesPerRequest: opts.forWorker ? null : 0,
    enableReadyCheck: false,
  });
}

/** For BullMQ Queue — fail fast when Redis is down. */
export const redisQueue = createRedisClient({ forWorker: false });

/** For BullMQ Worker — retry indefinitely (BullMQ requirement). */
export const redisWorker = createRedisClient({ forWorker: true });
```

### Queue (producer)

```typescript
// src/server/queues/region-resolution.queue.ts
import { Queue } from "bullmq";
import { redisQueue } from "@/src/lib/redis";

export type RegionResolutionJob = {
  syncLogId: string;
  screeningId: string;
  latitude: number;
  longitude: number;
};

export const REGION_RESOLUTION_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential" as const, delay: 1000 },
} as const;

export const regionResolutionQueue = new Queue<RegionResolutionJob>(
  "region-resolution",
  { connection: redisQueue }
);
```

### Worker (proses terpisah)

```typescript
// src/server/workers/region-resolution.worker.ts
import { Worker } from "bullmq";
import { redisWorker } from "@/src/lib/redis";

export const regionResolutionWorker = new Worker<RegionResolutionJob>(
  "region-resolution",
  async (job) => {
    const { screeningId, syncLogId, latitude, longitude } = job.data;
    await processRegionResolution(screeningId, syncLogId, latitude, longitude);
  },
  { connection: redisWorker, concurrency: 5 }
);

regionResolutionWorker.on("error", (err) => {
  console.error("[worker:region-resolution] Worker error:", err);
});
```

```typescript
// src/server/workers/index.ts — entry point `npm run worker`
import "./region-resolution.worker";
```

### Urutan di service (ringkas)

```
1. Simpan screening + SyncLog dalam satu transaksi
   - region_resolution_status = PENDING (GPS) / RESOLVED (MANUAL)
   - SyncLog.processing_status = PENDING (GPS) / NOT_REQUIRED (MANUAL)
2. Commit transaksi
3. Enqueue job ke BullMQ (membawa syncLogId dan koordinat GPS)
   - Berhasil → response ACCEPTED, processing_status = PENDING
   - Gagal enqueue → update SyncLog dan Screening ke FAILED,
     response tetap ACCEPTED + processing_status = FAILED + error_code = QUEUE_ENQUEUE_FAILED
```

> Worker berjalan sebagai proses Node terpisah (`npm run worker`), bukan di dalam Next.js.

---

## Pattern: Query Spasial (PostGIS)

Query spasial raw **hanya** boleh ada di `SpatialRepository`, selalu parameterized (tagged template), tidak boleh string-concatenate.

```typescript
// src/server/repositories/spatial.repository.ts
import { prisma } from "@/lib/prisma";

export class SpatialRepository {
  // Point-in-polygon: find the VILLAGE containing the coordinate (note: longitude first)
  async findVillageByPoint(latitude: number, longitude: number): Promise<string | null> {
    const rows = await prisma.$queryRaw<{ region_code: string }[]>`
      SELECT region_code
      FROM administrative_regions
      WHERE region_level = 'VILLAGE'
        AND ST_Covers(boundary, ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326))
      LIMIT 1
    `;
    return rows[0]?.region_code ?? null;
  }

  // Insert a screening whose location is a PostGIS point (Prisma cannot write geometry)
  async insertGpsScreening(/* params */): Promise<void> {
    await prisma.$executeRaw`
      INSERT INTO screenings (/* columns */, location)
      VALUES (/* values */, ST_SetSRID(ST_MakePoint(${0}, ${0}), 4326))
    `;
  }
}
```

> Tipe `boundary` (Polygon/MultiPolygon) dan SRID menyesuaikan data batas wilayah yang diimpor; sesuaikan deklarasi kolom di migrasi.

### Agregasi peta publik

Agregasi dihitung langsung dari `screenings` per `resolved_region_code` (tanpa tabel agregat). Catatan tanpa wilayah (`resolved_region_code IS NULL`) tidak ikut.

```typescript
// Di ScreeningRepository
async aggregateByRegion(where: Record<string, unknown>) {
  return prisma.screening.groupBy({
    by: ["resolvedRegionCode", "classification"],
    where: { ...where, resolvedRegionCode: { not: null } },
    _count: { _all: true },
  });
}
```

> Output Public API hanya berisi kode/nama wilayah, jumlah, dan distribusi klasifikasi. Jangan pernah menyertakan `child`, `location`, atau field individual lain di select.

---

## Pattern: Client Service

Client service adalah fungsi-fungsi pemanggil API dari sisi client (StatureMap).

```typescript
// src/services/map-service.ts
import { api } from "@/lib/api-client";
import type { PaginatedResponse, ApiSingleResponse } from "@/types/api";
import type { RegionAggregate, AdminScreening } from "@/types/map";

export const mapService = {
  // Public: aggregate only
  getPublicAggregates: (params?: Record<string, unknown>) =>
    api.get<ApiSingleResponse<RegionAggregate[]>>("/api/v1/public/map", params),

  // Admin: detailed data (auth required)
  getAdminScreenings: (params?: Record<string, unknown>) =>
    api.get<PaginatedResponse<AdminScreening>>("/api/v1/admin/screenings", params),
};
```

### API Client (`src/lib/api-client.ts`)

```typescript
import { api } from "@/lib/api-client";

const data = await api.get("/api/v1/admin/screenings", { page: 1, limit: 10 });
await api.post("/api/v1/admin/users", { name: "…", email: "…" });
```

---

## Pattern: Hook (React Query)

Hook adalah jembatan antara client service dan komponen React (TanStack React Query v5).

```typescript
// src/hooks/use-map.ts
"use client";

import { useQuery } from "@tanstack/react-query";
import { mapService } from "@/services/map-service";

export function usePublicAggregates(params?: Record<string, unknown>) {
  return useQuery({
    queryKey: ["public-map", params],
    queryFn: () => mapService.getPublicAggregates(params),
  });
}

export function useAdminScreenings(params?: Record<string, unknown>) {
  return useQuery({
    queryKey: ["admin-screenings", params],
    queryFn: () => mapService.getAdminScreenings(params),
  });
}
```

### Mutation dengan toast

```typescript
// src/hooks/use-users.ts
"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { userService } from "@/services/user-service";
import { toast } from "sonner";

export function useCreateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) => userService.createUser(data),
    onSuccess: () => {
      toast.success("Akun Nakes berhasil dibuat");
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (error: Error & { data?: Record<string, unknown> }) => {
      toast.error((error.data?.message as string) || "Gagal membuat akun");
    },
  });
}
```

---

## Auth Middleware

Middleware auth ada di `src/lib/api-middleware.ts`. Autentikasi memakai **email + password** dan **JWT** (Jose); password di-hash dengan bcryptjs. Tidak ada SSO.

### Perilaku yang wajib

1. Token tidak ada / tidak valid / kedaluwarsa → `401`.
2. Setelah token valid, middleware memuat akun dan memeriksa `account_status`. Akun `INACTIVE` → `403`.
3. Peran tidak sesuai → `403`.
4. `authUser` yang diteruskan ke handler berisi `{ id, email, role, workRegionCode }`; `workRegionCode` diambil dari akun (database), bukan dari payload klien.
5. Backend **tidak pernah menerima token kedaluwarsa**. Masa tenggang offline 7 hari hanya berlaku di aplikasi mobile untuk fungsi lokal.

### Wrapper

```typescript
// Wajib login (peran apa pun yang valid)
export const GET = jwtAuth(async (req, _ctx, authUser) => { /* … */ });

// Wajib login + cek peran
import { role, ADMIN_ROLES, NAKES_ROLES } from "@/lib/api-middleware";

export const POST = role(NAKES_ROLES, async (req, _ctx, authUser) => {
  // authUser.workRegionCode tersedia untuk Nakes
});

export const DELETE = role(ADMIN_ROLES, async (req, _ctx, authUser) => { /* … */ });
```

Endpoint publik (peta agregat) **tanpa wrapper**, tetapi hanya boleh memanggil service yang mengembalikan data agregat.

### Role & Sync Constants (`src/constants/common.tsx`)

Konstanta aktual di `src/constants/common.tsx`: `USER_ROLES` (`ADMIN`, `NAKES`), `ACCOUNT_STATUS`, `RECORD_STATUS`, `RECEIPT_STATUS`, `PROCESSING_STATUS`, `REGION_RESOLUTION_STATUS`, `SYNC_ERROR_CODES` (termasuk kode OCC: `VERSION_CONFLICT`, `IDEMPOTENCY_CONFLICT`, `BASE_VERSION_REQUIRED`, `DUPLICATE_CHILD_IN_BATCH`, `FORBIDDEN_REGION`, `CHILD_INACTIVE`, `CHILD_NOT_FOUND`, `VALIDATION_ERROR`, `WORK_REGION_NOT_FOUND`, `MANUAL_REGION_MISMATCH`, `SERVER_ERROR`, `QUEUE_ENQUEUE_FAILED`, `WORKER_PROCESSING_FAILED`). Array `ADMIN_ROLES`, `NAKES_ROLES`, dan `ALL_ROLES` diekspor dari `src/lib/api-middleware.ts`.

### Sign & Verify JWT

```typescript
import { signToken, verifyToken } from "@/lib/auth-utils";

// Sign token (saat login)
const token = await signToken({ sub: user.id, role: user.role });

// Verify token
const payload = await verifyToken(token);
if (!payload) throw new Error("Token tidak valid");
```

> Isi minimal token cukup `sub` dan `role`. Data lain (email, wilayah kerja, status akun) dibaca dari database pada setiap request agar perubahan oleh Admin berlaku segera.

---

## Menambah Domain Baru

Contoh: domain **Screening**. Ikuti urutan ini:

### 1. Tambah model di `prisma/schema.prisma`

UUID sebagai ID, `@map` snake_case, tanpa `deletedAt`, FK `onDelete: Restrict`.

```bash
npx prisma generate
npm run db:migrate
# jika ada kolom/indeks spasial: npx prisma migrate dev --create-only
```

### 2. Buat Repository

```
src/server/repositories/screening/screening.repository.ts
```

Daftarkan di `src/server/repositories/index.ts`.

### 3. Buat Service

```
src/server/services/screening/screening.service.ts
```

Daftarkan di `src/server/services/index.ts`.

### 4. Buat Validator

```
src/server/validators/screening.validator.ts
```

Daftarkan di `src/server/validators/index.ts`.

### 5. Buat API Routes

```
src/app/api/v1/admin/screenings/route.ts
```

### 6. Buat TypeScript Types

```
src/types/screening.ts
```

### 7. Buat Client Service, Hook, lalu UI

```
src/services/screening-service.ts
src/hooks/use-screenings.ts
```

### 8. Tulis test

Skenario yang relevan dengan aturan domain (lihat `docs/domain-rules.md` bagian 10).

### 9. Cantumkan ID persyaratan PRD

Di PR/commit (mis. `WEB-04a`, `DAT-R5`).

---

## Scripts

```bash
npm run dev          # development server
npm run build        # prisma generate + next build
npm run start        # production server
npm run worker       # BullMQ worker
npm run lint         # eslint check
npm run test         # test

npm run db:generate  # generate Prisma client
npm run db:migrate   # buat + apply migration
npm run db:studio    # buka Prisma Studio
```

> Hindari `db:push` — ekstensi PostGIS dan indeks GiST dibuat lewat migrasi SQL manual.
> <!-- TODO: sesuaikan script dengan package.json aktual -->

---

## Untuk Agent AI

Bagian ini khusus untuk agent AI yang bekerja di project ini.

### File yang Wajib Dibaca Agent

| File                   | Isi                                                                            |
| ---------------------- | ------------------------------------------------------------------------------ |
| `AGENTS.md`            | Aturan umum, response contract, query contract                                 |
| `PRD.md`               | Kebutuhan produk, ID persyaratan, kriteria penerimaan                          |
| `docs/domain-rules.md` | Aturan domain (idempotensi, status, lokasi, worker, privasi, endpoint sync)    |
| `docs/architecture.md` | Pola kode dan contoh (file ini)                                                |
| `docs/api-contratct.md` | Ringkasan endpoint dan payload (ejaan nama file aktual)                         |

> Jika project memakai `CLAUDE.md`, isinya cukup `@AGENTS.md` agar `AGENTS.md` ikut dimuat otomatis.

### Cara Prompt yang Benar untuk Project Ini

```
// Contoh prompt yang baik:
Implementasikan endpoint POST /api/v1/sync/push untuk entitas children (WEB-01).
Ikuti urutan arsitektur: repository → service → validator → API route.
Baca docs/domain-rules.md bagian 1–3 dan 8. Idempotensi lewat change_id + payload_hash.
Tulis test untuk ALREADY_RECEIVED dan CONFLICT.
```

```
// Contoh prompt yang kurang baik:
Buatkan API sync.
```

### Checklist Setelah Menambah Domain Baru

- [ ] Model ada di `prisma/schema.prisma` (UUID, snake_case `@map`, tanpa `deletedAt`, FK `Restrict`)
- [ ] `npx prisma generate` dan migrasi sudah dijalankan (migrasi manual jika ada kolom/indeks spasial)
- [ ] Repository extends `BaseRepository`, `modelName` benar (camelCase Prisma)
- [ ] Tidak ada query Prisma di luar repository (kecuali raw spasial di `SpatialRepository`, parameterized)
- [ ] Service hanya punya static methods; identitas dan wilayah dari token/akun, bukan payload
- [ ] Validator memakai `import { z } from "zod/v4"` dan di-export dari `server/validators/index.ts`
- [ ] Repository dan service di-export dari `index.ts` masing-masing
- [ ] API route non-sync memakai `apiResponse`/`paginatedResponse`/`errorResponse`; sync mengikuti kontraknya
- [ ] API route terproteksi dengan `jwtAuth`/`role`; endpoint publik hanya mengembalikan agregat
- [ ] Tidak ada operasi jaringan (enqueue, HTTP) di dalam transaksi database
- [ ] Constants role/status dipakai (tidak ada hardcoded string)
- [ ] Client service memakai `api.get`/`api.post`; hook memakai `useQuery`/`useMutation` dengan invalidasi cache benar
- [ ] Test untuk skenario domain terkait sudah ada
- [ ] TypeScript compile tanpa error (`npx tsc --noEmit`)

---
