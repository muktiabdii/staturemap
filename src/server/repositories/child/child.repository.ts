import { BaseRepository } from "@/src/server/repositories/base.repository";
import { prisma } from "@/src/lib/prisma";
import { isUniqueViolation } from "@/src/lib/utils";
import type { Child, Gender, Prisma } from "@/src/generated/prisma/client";
import { RECORD_STATUS, SYNC_ERROR_CODES } from "@/src/constants/common";

export type ChildForValidation = {
  childId: string;
  recordStatus: string;
  assignedRegionId: string | null;
};

export type ApplyChangeInput = {
  changeId: string;
  childId: string;
  submittedByUserId: string;
  assignedRegionId: string;
  payloadHash: string;
  // OCC base version: 0 = create, > 0 = update, null/undefined = legacy client
  baseVersion?: number | null;
  data: {
    name: string;
    dateOfBirth: Date;
    gender: Gender;
    address: string;
  };
};

// Outcome of applyChange; error codes are the contract values in docs/api-contratct.md
export type ApplyChangeResult =
  | { status: "ACCEPTED"; serverVersion: number }
  | { status: "ALREADY_RECEIVED"; serverVersion: number }
  | { status: "CONFLICT"; errorCode: typeof SYNC_ERROR_CODES.IDEMPOTENCY_CONFLICT }
  | {
      status: "CONFLICT";
      errorCode: typeof SYNC_ERROR_CODES.VERSION_CONFLICT;
      serverVersion: number;
      serverRecord: ChildServerRecord;
    }
  | {
      status: "REJECTED";
      errorCode:
        | typeof SYNC_ERROR_CODES.BASE_VERSION_REQUIRED
        | typeof SYNC_ERROR_CODES.CHILD_INACTIVE;
      serverVersion: number;
      serverRecord: ChildServerRecord;
    }
  | {
      status: "REJECTED";
      errorCode:
        | typeof SYNC_ERROR_CODES.FORBIDDEN_REGION
        | typeof SYNC_ERROR_CODES.CHILD_NOT_FOUND;
    };

// Shape returned to the mobile client on pull
export type ChildPullItem = {
  child_id: string;
  name: string;
  date_of_birth: string;
  gender: string;
  address: string;
  record_status: string;
  server_version: number;
  updated_at: string;
};

// Latest server snapshot returned on conflict; same shape as a pull item
export type ChildServerRecord = ChildPullItem;

// Pull row pairing the API item with PostgreSQL's full-precision cursor timestamp
export type ChildPullRow = {
  item: ChildPullItem;
  cursorUpdatedAt: string;
};

// Decoded cursor position used internally for keyset pagination
export type PullCursor = {
  updatedAt: string;
  childId: string;
};

// Shape returned to Admin — includes region info, excludes internal user IDs
export type AdminChildItem = {
  childId: string;
  name: string;
  dateOfBirth: Date;
  gender: string;
  address: string;
  recordStatus: string;
  serverVersion: number;
  assignedRegion: {
    id: string;
    regionCode: string;
    regionName: string;
    regionLevel: string;
  } | null;
  createdAt: Date;
  updatedAt: Date;
};

// Fields Admin is allowed to change
export type UpdateChildByAdminData = {
  name?: string;
  dateOfBirth?: Date;
  gender?: Gender;
  address?: string;
  updatedByUserId: string;
};

const ADMIN_CHILD_SELECT = {
  childId: true,
  name: true,
  dateOfBirth: true,
  gender: true,
  address: true,
  recordStatus: true,
  serverVersion: true,
  assignedRegion: {
    select: { id: true, regionCode: true, regionName: true, regionLevel: true },
  },
  createdAt: true,
  updatedAt: true,
} as const;

export class ChildRepository extends BaseRepository<Child> {
  protected modelName = "child";

  // Generic mutators are blocked: they would change a Child without bumping server_version
  async update(): Promise<never> {
    throw new Error("ChildRepository.update is disabled; use applyChange, updateByAdmin, or deactivateByAdmin");
  }

  async upsert(): Promise<never> {
    throw new Error("ChildRepository.upsert is disabled; use applyChange");
  }

  async delete(): Promise<never> {
    throw new Error("ChildRepository.delete is disabled; children are never hard-deleted");
  }

  /**
   * Finds a child by ID, returning only the fields needed for validation.
   * Returns null if not found.
   */
  async findChildForValidation(childId: string): Promise<ChildForValidation | null> {
    return this.model.findUnique({
      where: { childId },
      select: { childId: true, recordStatus: true, assignedRegionId: true },
    }) as Promise<ChildForValidation | null>;
  }

  /**
   * Lists children for Admin with optional filters and pagination.
   *
   * Filters:
   * - assignedRegionIds: pre-computed descendant UUIDs from region filter
   * - recordStatus: "ACTIVE" | "INACTIVE"
   * - search: case-insensitive match on name
   */
  async findManyAdmin(filters: {
    assignedRegionIds?: string[];
    recordStatus?: string;
    search?: string;
    page: number;
    limit: number;
    sort: Record<string, "asc" | "desc">;
  }): Promise<{ data: AdminChildItem[]; total: number }> {
    const where: Record<string, unknown> = {};

    if (filters.assignedRegionIds && filters.assignedRegionIds.length > 0) {
      where.assignedRegionId = { in: filters.assignedRegionIds };
    }
    if (filters.recordStatus) {
      where.recordStatus = filters.recordStatus;
    }
    if (filters.search) {
      where.name = { contains: filters.search, mode: "insensitive" };
    }

    const [data, total] = await Promise.all([
      this.model.findMany({
        where,
        select: ADMIN_CHILD_SELECT,
        orderBy: filters.sort,
        skip: (filters.page - 1) * filters.limit,
        take: filters.limit,
      }) as Promise<AdminChildItem[]>,
      this.model.count({ where }),
    ]);

    return { data, total };
  }

  /** Finds a single child by ID for Admin view. Returns null if not found. */
  async findByIdAdmin(childId: string): Promise<AdminChildItem | null> {
    return this.model.findUnique({
      where: { childId },
      select: ADMIN_CHILD_SELECT,
    }) as Promise<AdminChildItem | null>;
  }

  /**
   * Updates mutable profile fields as Admin. Never touches assignedRegionId,
   * createdByUserId, or recordStatus. updatedAt is bumped automatically by
   * Prisma @updatedAt so sync pull picks up the change.
   */
  async updateByAdmin(childId: string, data: UpdateChildByAdminData): Promise<AdminChildItem | null> {
    try {
      return await this.model.update({
        where: { childId },
        data: {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.dateOfBirth !== undefined ? { dateOfBirth: data.dateOfBirth } : {}),
          ...(data.gender !== undefined ? { gender: data.gender } : {}),
          ...(data.address !== undefined ? { address: data.address } : {}),
          updatedByUserId: data.updatedByUserId,
          // Atomic bump; concurrent pushes with the old base_version will conflict
          serverVersion: { increment: 1 },
        },
        select: ADMIN_CHILD_SELECT,
      }) as AdminChildItem;
    } catch (err) {
      // P2025 = record not found on update
      if (err instanceof Error && "code" in err && (err as { code: string }).code === "P2025") {
        return null;
      }
      throw err;
    }
  }

  /**
   * Soft-deactivates a child (recordStatus = INACTIVE). Idempotent:
   * deactivating an already-INACTIVE child is a no-op that returns the row.
   * Re-activation is not supported (consistent with Nakes account lifecycle).
   */
  async deactivateByAdmin(childId: string, updatedByUserId: string): Promise<AdminChildItem | null> {
    // Conditional single statement: only the ACTIVE -> INACTIVE transition bumps the version once
    await prisma.child.updateMany({
      where: { childId, recordStatus: RECORD_STATUS.ACTIVE },
      data: {
        recordStatus: RECORD_STATUS.INACTIVE,
        updatedByUserId,
        serverVersion: { increment: 1 },
        updatedAt: new Date(),
      },
    });

    // Not found -> null; already INACTIVE -> unchanged row (idempotent)
    return this.findByIdAdmin(childId);
  }

  /**
   * Fetches a page of children for a Nakes's work region using keyset pagination.
   *
   * When a cursor is provided, only records strictly after the cursor position
   * are returned. This prevents data loss when multiple records share the same
   * updatedAt timestamp.
   */
  async findForPull(
    assignedRegionId: string,
    cursor: PullCursor | null,
    limit: number
  ): Promise<ChildPullRow[]> {
    type RawRow = {
      child_id: string;
      name: string;
      date_of_birth: Date;
      gender: string;
      address: string;
      record_status: string;
      server_version: number;
      updated_at: Date;
      cursor_updated_at: string;
    };

    let rows: RawRow[];

    if (cursor) {
      // Cast cursor string directly in PostgreSQL to preserve TIMESTAMPTZ(6) microseconds
      rows = await prisma.$queryRaw<RawRow[]>`
        SELECT
          child_id,
          name,
          date_of_birth,
          gender::text,
          address,
          record_status::text,
          server_version,
          updated_at,
          to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_updated_at
        FROM children
        WHERE assigned_region_id = ${assignedRegionId}::uuid
          AND (updated_at, child_id) > (${cursor.updatedAt}::timestamptz, ${cursor.childId}::uuid)
        ORDER BY updated_at ASC, child_id ASC
        LIMIT ${limit}
      `;
    } else {
      rows = await prisma.$queryRaw<RawRow[]>`
        SELECT
          child_id,
          name,
          date_of_birth,
          gender::text,
          address,
          record_status::text,
          server_version,
          updated_at,
          to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_updated_at
        FROM children
        WHERE assigned_region_id = ${assignedRegionId}::uuid
        ORDER BY updated_at ASC, child_id ASC
        LIMIT ${limit}
      `;
    }

    return rows.map((r) => ({
      item: {
        child_id: r.child_id,
        name: r.name,
        date_of_birth: r.date_of_birth.toISOString().slice(0, 10),
        gender: r.gender,
        address: r.address,
        record_status: r.record_status,
        server_version: r.server_version,
        updated_at: r.updated_at.toISOString(),
      },
      cursorUpdatedAt: r.cursor_updated_at,
    }));
  }

  /**
   * Returns the latest server snapshot of a child (same shape as a pull item),
   * or null if it does not exist. Never written to SyncLog.
   */
  async findSnapshot(childId: string): Promise<ChildServerRecord | null> {
    const row = await prisma.child.findUnique({
      where: { childId },
      select: CHILD_SNAPSHOT_SELECT,
    });
    return row ? toServerRecord(row) : null;
  }

  /**
   * Applies a profile change with optimistic concurrency control (server_version).
   *
   * 1. Idempotency (change_id) is always checked first, outside the transaction.
   * 2. In one transaction:
   *    - child does not exist: createMany(skipDuplicates) with server_version = 1
   *      (base_version 0 or empty); base_version > 0 -> CHILD_NOT_FOUND.
   *    - child exists and base_version > 0: conditional updateMany on
   *      (childId, assignedRegionId, ACTIVE, serverVersion = base_version) with an
   *      atomic increment. Under READ COMMITTED a concurrent writer that commits first
   *      makes the WHERE fail (count = 0), so only one of two same-base updates wins.
   *    - any write that affects 0 rows is classified with fresh reads (change_id is
   *      re-checked first, so a concurrent identical retry is ALREADY_RECEIVED).
   *    - ProfileChangeOperation (with base/result version) is created in the same
   *      transaction as the child write.
   * 3. P2002 is resolved by constraint target (change_id vs child_id).
   *
   * assignedRegionId must come from the authenticated Nakes, never the payload.
   * Updates never touch assignedRegionId or recordStatus.
   */
  async applyChange(input: ApplyChangeInput): Promise<ApplyChangeResult> {
    const baseVersion = input.baseVersion ?? null;

    // 1. Early idempotency check, always before any version check
    const early = await this.resolveIdempotency(prisma, input.changeId, input.payloadHash);
    if (early) return early;

    try {
      return await prisma.$transaction((tx) => this.applyInTransaction(tx, input, baseVersion));
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;

      const violation = parseUniqueViolation(err);

      // Same change_id inserted concurrently: the loser reports the existing outcome
      if (isChangeIdPkViolation(violation)) {
        const raced = await this.resolveIdempotency(prisma, input.changeId, input.payloadHash);
        if (raced) return raced;
        throw err;
      }

      // Same child_id created concurrently: never overwrite, classify against current state
      if (isChildIdPkViolation(violation)) {
        return this.classify(prisma, input, baseVersion);
      }

      throw err;
    }
  }

  private async applyInTransaction(
    tx: Prisma.TransactionClient,
    input: ApplyChangeInput,
    baseVersion: number | null
  ): Promise<ApplyChangeResult> {
    const existing = await tx.child.findUnique({
      where: { childId: input.childId },
      select: { childId: true },
    });

    if (!existing) {
      if (baseVersion !== null && baseVersion > 0) {
        return { status: "REJECTED", errorCode: SYNC_ERROR_CODES.CHILD_NOT_FOUND };
      }

      // ON CONFLICT DO NOTHING: a concurrent create never overwrites and never aborts the tx
      const created = await tx.child.createMany({
        data: [
          {
            childId: input.childId,
            name: input.data.name,
            dateOfBirth: input.data.dateOfBirth,
            gender: input.data.gender,
            address: input.data.address,
            assignedRegionId: input.assignedRegionId,
            createdByUserId: input.submittedByUserId,
            recordStatus: RECORD_STATUS.ACTIVE,
            serverVersion: 1,
          },
        ],
        skipDuplicates: true,
      });

      if (created.count === 1) {
        await this.recordOperation(tx, input, 0, 1);
        return { status: "ACCEPTED", serverVersion: 1 };
      }

      // Child appeared between the read and the insert
      return this.classify(tx, input, baseVersion);
    }

    if (baseVersion !== null && baseVersion > 0) {
      const updated = await tx.child.updateMany({
        where: {
          childId: input.childId,
          assignedRegionId: input.assignedRegionId,
          recordStatus: RECORD_STATUS.ACTIVE,
          serverVersion: baseVersion,
        },
        data: {
          name: input.data.name,
          dateOfBirth: input.data.dateOfBirth,
          gender: input.data.gender,
          address: input.data.address,
          updatedByUserId: input.submittedByUserId,
          serverVersion: { increment: 1 },
          updatedAt: new Date(),
        },
      });

      if (updated.count === 1) {
        // The WHERE clause guarantees the previous version was baseVersion
        const resultVersion = baseVersion + 1;
        await this.recordOperation(tx, input, baseVersion, resultVersion);
        return { status: "ACCEPTED", serverVersion: resultVersion };
      }
    }

    // base_version null/0 on an existing child, or the conditional update matched nothing
    return this.classify(tx, input, baseVersion);
  }

  private async recordOperation(
    tx: Prisma.TransactionClient,
    input: ApplyChangeInput,
    baseVersion: number,
    resultVersion: number
  ): Promise<void> {
    // changeId is the PK: a duplicate throws P2002 and rolls back the child write
    await tx.profileChangeOperation.create({
      data: {
        changeId: input.changeId,
        childId: input.childId,
        submittedByUserId: input.submittedByUserId,
        payloadHash: input.payloadHash,
        baseVersion,
        resultVersion,
      },
    });
  }

  /**
   * Returns the already-recorded outcome of a change_id, or null if it was never applied.
   * Same hash -> ALREADY_RECEIVED (with the stored result version); different hash ->
   * IDEMPOTENCY_CONFLICT. Rows created before OCC (null result_version) fall back to the
   * current child version.
   */
  private async resolveIdempotency(
    db: Prisma.TransactionClient,
    changeId: string,
    payloadHash: string
  ): Promise<ApplyChangeResult | null> {
    const operation = await db.profileChangeOperation.findUnique({
      where: { changeId },
      select: { payloadHash: true, resultVersion: true, childId: true },
    });
    if (!operation) return null;

    if (operation.payloadHash !== payloadHash) {
      return { status: "CONFLICT", errorCode: SYNC_ERROR_CODES.IDEMPOTENCY_CONFLICT };
    }

    let serverVersion = operation.resultVersion;
    if (serverVersion === null) {
      const child = await db.child.findUnique({
        where: { childId: operation.childId },
        select: { serverVersion: true },
      });
      if (!child) throw new Error("Profile change operation references a missing child");
      serverVersion = child.serverVersion;
    }

    return { status: "ALREADY_RECEIVED", serverVersion };
  }

  /**
   * Explains why a write was not applied, using fresh reads. Order matters:
   * change_id -> existence -> region -> INACTIVE -> missing base_version -> version mismatch.
   * Never writes. Snapshots are only returned for children in the Nakes's own region.
   */
  private async classify(
    db: Prisma.TransactionClient,
    input: ApplyChangeInput,
    baseVersion: number | null
  ): Promise<ApplyChangeResult> {
    // A concurrent identical retry must stay ALREADY_RECEIVED, not VERSION_CONFLICT
    const idempotent = await this.resolveIdempotency(db, input.changeId, input.payloadHash);
    if (idempotent) return idempotent;

    const child = await db.child.findUnique({
      where: { childId: input.childId },
      select: CHILD_SNAPSHOT_SELECT,
    });

    if (!child) {
      if (baseVersion !== null && baseVersion > 0) {
        return { status: "REJECTED", errorCode: SYNC_ERROR_CODES.CHILD_NOT_FOUND };
      }
      // Create was skipped for a conflicting row that then vanished; let the caller retry
      throw new Error("Child state changed during classification");
    }

    if (child.assignedRegionId !== input.assignedRegionId) {
      return { status: "REJECTED", errorCode: SYNC_ERROR_CODES.FORBIDDEN_REGION };
    }

    const serverRecord = toServerRecord(child);

    if (child.recordStatus === RECORD_STATUS.INACTIVE) {
      return {
        status: "REJECTED",
        errorCode: SYNC_ERROR_CODES.CHILD_INACTIVE,
        serverVersion: child.serverVersion,
        serverRecord,
      };
    }

    if (baseVersion === null) {
      return {
        status: "REJECTED",
        errorCode: SYNC_ERROR_CODES.BASE_VERSION_REQUIRED,
        serverVersion: child.serverVersion,
        serverRecord,
      };
    }

    if (baseVersion !== child.serverVersion) {
      return {
        status: "CONFLICT",
        errorCode: SYNC_ERROR_CODES.VERSION_CONFLICT,
        serverVersion: child.serverVersion,
        serverRecord,
      };
    }

    // Conditional write matched nothing yet every condition now holds: surface as a retryable error
    throw new Error("Conditional update failed although state matches base_version");
  }
}

// Fields needed to build a server_record and to classify a rejected write
const CHILD_SNAPSHOT_SELECT = {
  childId: true,
  name: true,
  dateOfBirth: true,
  gender: true,
  address: true,
  recordStatus: true,
  assignedRegionId: true,
  serverVersion: true,
  updatedAt: true,
} as const;

type ChildSnapshotRow = {
  childId: string;
  name: string;
  dateOfBirth: Date;
  gender: string;
  address: string;
  recordStatus: string;
  assignedRegionId: string | null;
  serverVersion: number;
  updatedAt: Date;
};

function toServerRecord(row: ChildSnapshotRow): ChildServerRecord {
  return {
    child_id: row.childId,
    name: row.name,
    date_of_birth: row.dateOfBirth.toISOString().slice(0, 10),
    gender: row.gender,
    address: row.address,
    record_status: row.recordStatus,
    server_version: row.serverVersion,
    updated_at: row.updatedAt.toISOString(),
  };
}

// Prisma reports P2002 metadata as { modelName?, target?: string | string[] }
type UniqueViolationMeta = {
  modelName: string | null;
  targets: string[];
};

function parseUniqueViolation(err: unknown): UniqueViolationMeta {
  const meta = (err as { meta?: { modelName?: unknown; target?: unknown } } | null)?.meta;
  const modelName = typeof meta?.modelName === "string" ? meta.modelName.toLowerCase() : null;
  const rawTarget = meta?.target;
  const list = Array.isArray(rawTarget)
    ? rawTarget
    : typeof rawTarget === "string"
      ? [rawTarget]
      : [];
  const targets = list.map((t) => String(t).replaceAll('"', "").trim().toLowerCase());
  return { modelName, targets };
}

function isChangeIdPkViolation(violation: UniqueViolationMeta): boolean {
  if (violation.modelName !== null && violation.modelName !== "profilechangeoperation") {
    return false;
  }
  if (violation.targets.length !== 1) return false;
  const target = violation.targets[0];
  return (
    target === "change_id" ||
    target === "changeid" ||
    target === "profile_change_operations_pkey"
  );
}

function isChildIdPkViolation(violation: UniqueViolationMeta): boolean {
  if (violation.modelName !== null && violation.modelName !== "child") {
    return false;
  }
  if (violation.targets.length !== 1) return false;
  const target = violation.targets[0];
  return (
    target === "child_id" ||
    target === "childid" ||
    target === "children_pkey"
  );
}
