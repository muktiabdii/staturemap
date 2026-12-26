import crypto from "crypto";
import {
  ChildRepository,
  RegionRepository,
  ScreeningRepository,
  SyncLogRepository,
} from "@/src/server/repositories";
import { hashPayload } from "@/src/lib/utils";
import { pushChildSchema, pushScreeningSchema } from "@/src/server/validators";
import { regionResolutionQueue, REGION_RESOLUTION_JOB_OPTIONS } from "@/src/server/queues/region-resolution.queue";
import type { ApplyChangeResult, ChildServerRecord } from "@/src/server/repositories";
import type { PushChildInput } from "@/src/server/validators";
import {
  PROCESSING_STATUS,
  RECEIPT_STATUS,
  RECORD_STATUS,
  SYNC_ERROR_CODES,
} from "@/src/constants/common";
import type { AuthUser } from "@/src/lib/api-middleware";
import type { Gender } from "@/src/generated/prisma/client";

const childRepo = new ChildRepository();
const regionRepo = new RegionRepository();
const screeningRepo = new ScreeningRepository();
const syncLogRepo = new SyncLogRepository();

// ─── Result shapes ────────────────────────────────────────────────────────────

export type ChildItemResult = {
  entity_id: string;
  change_id: string;
  receipt_status: "ACCEPTED" | "ALREADY_RECEIVED" | "CONFLICT" | "REJECTED";
  processing_status: "NOT_REQUIRED";
  error_code: string | null;
  error_message: string | null;
  server_version: number | null;
  server_record: ChildServerRecord | null;
};

export type ScreeningItemResult = {
  entity_id: string;
  receipt_status: "ACCEPTED" | "ALREADY_RECEIVED" | "CONFLICT" | "REJECTED";
  processing_status: "NOT_REQUIRED" | "PENDING" | "FAILED";
  error_code: string | null;
  error_message: string | null;
};

// ─── SyncService ─────────────────────────────────────────────────────────────

export class SyncService {
  /**
   * Processes a batch of child profiles. Shape validation and duplicate child_id
   * checks run before parallel execution; all occurrences of a duplicated child_id
   * are rejected without hitting the repository. Returns one result per item in
   * submission order and writes a SyncLog (metadata only) for every item.
   */
  static async processChildren(
    authUser: AuthUser,
    rawItems: unknown[]
  ): Promise<ChildItemResult[]> {
    const workRegion = authUser.workRegionCode
      ? await regionRepo.findByCode(authUser.workRegionCode)
      : null;

    // Pre-pass: validate shape and count normalized child_ids (case-insensitive UUID)
    const parsedItems = rawItems.map((raw) => pushChildSchema.safeParse(raw));
    const childIdCounts = new Map<string, number>();
    for (const parsed of parsedItems) {
      if (!parsed.success) continue;
      const normalizedId = parsed.data.child_id.toLowerCase();
      childIdCounts.set(normalizedId, (childIdCounts.get(normalizedId) ?? 0) + 1);
    }

    return Promise.all(
      rawItems.map((raw, index) => {
        const parsed = parsedItems[index];
        if (!parsed.success) {
          return SyncService.rejectInvalidChild(authUser.id, raw, parsed.error.issues[0]?.message);
        }

        const item = parsed.data;
        if ((childIdCounts.get(item.child_id.toLowerCase()) ?? 0) > 1) {
          return SyncService.rejectDuplicateChild(authUser.id, item.child_id, item.change_id);
        }

        return SyncService.processOneChild(authUser, workRegion, item);
      })
    );
  }

  /**
   * Processes a batch of screenings independently of child push outcomes.
   * Each screening validates child existence, region authorization, and ACTIVE
   * status directly against the database. Writes a SyncLog for every item.
   * GPS screenings are enqueued after the DB transaction commits; enqueue
   * failures never alter child profile results.
   */
  static async processScreenings(
    authUser: AuthUser,
    rawItems: unknown[]
  ): Promise<ScreeningItemResult[]> {
    const workRegion = authUser.workRegionCode
      ? await regionRepo.findByCode(authUser.workRegionCode)
      : null;

    return Promise.all(
      rawItems.map((raw) =>
        SyncService.processOneScreening(authUser, workRegion, raw)
      )
    );
  }

  // ─── Child ────────────────────────────────────────────────────────────────

  private static async rejectInvalidChild(
    submittedByUserId: string,
    raw: unknown,
    message?: string
  ): Promise<ChildItemResult> {
    const result = SyncService.childResult(
      typeof (raw as Record<string, unknown>)?.child_id === "string"
        ? ((raw as Record<string, unknown>).child_id as string)
        : "",
      typeof (raw as Record<string, unknown>)?.change_id === "string"
        ? ((raw as Record<string, unknown>).change_id as string)
        : "",
      RECEIPT_STATUS.REJECTED,
      SYNC_ERROR_CODES.VALIDATION_ERROR,
      message ?? "Validasi gagal"
    );
    await SyncService.writeChildLog(submittedByUserId, result, null);
    return result;
  }

  private static async rejectDuplicateChild(
    submittedByUserId: string,
    childId: string,
    changeId: string
  ): Promise<ChildItemResult> {
    const result = SyncService.childResult(
      childId,
      changeId,
      RECEIPT_STATUS.REJECTED,
      SYNC_ERROR_CODES.DUPLICATE_CHILD_IN_BATCH,
      "child_id duplikat dalam satu batch sinkronisasi"
    );
    await SyncService.writeChildLog(submittedByUserId, result, null);
    return result;
  }

  private static async processOneChild(
    authUser: AuthUser,
    workRegion: { id: string; regionCode: string } | null,
    item: PushChildInput
  ): Promise<ChildItemResult> {

    // 1. Work region guard
    if (!workRegion) {
      const result = SyncService.childResult(
        item.child_id,
        item.change_id,
        RECEIPT_STATUS.REJECTED,
        SYNC_ERROR_CODES.WORK_REGION_NOT_FOUND,
        "Wilayah kerja Nakes tidak ditemukan"
      );
      await SyncService.writeChildLog(authUser.id, result, null);
      return result;
    }

    // 2. Canonical payload hash (excludes change_id and base_version)
    const canonicalPayload: Record<string, unknown> = {
      child_id: item.child_id,
      name: item.name,
      date_of_birth: item.date_of_birth,
      gender: item.gender,
      address: item.address,
    };
    const payloadHash = hashPayload(canonicalPayload);

    // 3. Apply change with OCC + idempotency in ChildRepository
    let result: ChildItemResult;
    try {
      const applyResult = await childRepo.applyChange({
        changeId: item.change_id,
        childId: item.child_id,
        submittedByUserId: authUser.id,
        assignedRegionId: workRegion.id,
        payloadHash,
        baseVersion: item.base_version,
        data: {
          name: item.name,
          dateOfBirth: new Date(item.date_of_birth),
          gender: item.gender as Gender,
          address: item.address,
        },
      });
      result = SyncService.mapApplyChangeResult(item.child_id, item.change_id, applyResult);
    } catch {
      result = SyncService.childResult(
        item.child_id,
        item.change_id,
        RECEIPT_STATUS.REJECTED,
        SYNC_ERROR_CODES.SERVER_ERROR,
        "Terjadi kesalahan saat memproses profil"
      );
    }

    // 4. Write SyncLog (metadata only, never server_record)
    await SyncService.writeChildLog(authUser.id, result, payloadHash);
    return result;
  }

  private static mapApplyChangeResult(
    childId: string,
    changeId: string,
    applyResult: ApplyChangeResult
  ): ChildItemResult {
    switch (applyResult.status) {
      case "ACCEPTED":
        return SyncService.childResult(
          childId,
          changeId,
          RECEIPT_STATUS.ACCEPTED,
          null,
          null,
          applyResult.serverVersion,
          null
        );
      case "ALREADY_RECEIVED":
        return SyncService.childResult(
          childId,
          changeId,
          RECEIPT_STATUS.ALREADY_RECEIVED,
          null,
          null,
          applyResult.serverVersion,
          null
        );
      case "CONFLICT":
        if (applyResult.errorCode === SYNC_ERROR_CODES.IDEMPOTENCY_CONFLICT) {
          return SyncService.childResult(
            childId,
            changeId,
            RECEIPT_STATUS.CONFLICT,
            SYNC_ERROR_CODES.IDEMPOTENCY_CONFLICT,
            "change_id sudah digunakan dengan payload berbeda"
          );
        }
        // Invariant: VERSION_CONFLICT must always carry server_record
        if (!applyResult.serverRecord) {
          return SyncService.childResult(
            childId,
            changeId,
            RECEIPT_STATUS.REJECTED,
            SYNC_ERROR_CODES.SERVER_ERROR,
            "Terjadi kesalahan saat memproses profil"
          );
        }
        return SyncService.childResult(
          childId,
          changeId,
          RECEIPT_STATUS.CONFLICT,
          SYNC_ERROR_CODES.VERSION_CONFLICT,
          "Versi profil di server berbeda dari base_version",
          applyResult.serverVersion,
          applyResult.serverRecord
        );
      case "REJECTED":
        if (applyResult.errorCode === SYNC_ERROR_CODES.BASE_VERSION_REQUIRED) {
          // Invariant: BASE_VERSION_REQUIRED must always carry server_record
          if (!applyResult.serverRecord) {
            return SyncService.childResult(
              childId,
              changeId,
              RECEIPT_STATUS.REJECTED,
              SYNC_ERROR_CODES.SERVER_ERROR,
              "Terjadi kesalahan saat memproses profil"
            );
          }
          return SyncService.childResult(
            childId,
            changeId,
            RECEIPT_STATUS.REJECTED,
            SYNC_ERROR_CODES.BASE_VERSION_REQUIRED,
            "base_version wajib untuk memperbarui profil yang sudah ada",
            applyResult.serverVersion,
            applyResult.serverRecord
          );
        }
        if (applyResult.errorCode === SYNC_ERROR_CODES.CHILD_INACTIVE) {
          return SyncService.childResult(
            childId,
            changeId,
            RECEIPT_STATUS.REJECTED,
            SYNC_ERROR_CODES.CHILD_INACTIVE,
            "Profil anak tidak aktif; perubahan tidak dapat diterima",
            applyResult.serverVersion,
            applyResult.serverRecord ?? null
          );
        }
        if (applyResult.errorCode === SYNC_ERROR_CODES.FORBIDDEN_REGION) {
          // Never leak snapshot for children outside the Nakes's work region
          return SyncService.childResult(
            childId,
            changeId,
            RECEIPT_STATUS.REJECTED,
            SYNC_ERROR_CODES.FORBIDDEN_REGION,
            "Profil anak berada di luar wilayah kerja Nakes"
          );
        }
        return SyncService.childResult(
          childId,
          changeId,
          RECEIPT_STATUS.REJECTED,
          SYNC_ERROR_CODES.CHILD_NOT_FOUND,
          "Profil anak tidak ditemukan"
        );
    }
  }

  // ─── Screening ────────────────────────────────────────────────────────────

  private static async processOneScreening(
    authUser: AuthUser,
    workRegion: { id: string; regionCode: string } | null,
    raw: unknown
  ): Promise<ScreeningItemResult> {

    // 1. Shape validation
    const parsed = pushScreeningSchema.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const result = SyncService.screeningResult(
        typeof (raw as Record<string, unknown>)?.screening_id === "string"
          ? ((raw as Record<string, unknown>).screening_id as string)
          : "",
        RECEIPT_STATUS.REJECTED,
        PROCESSING_STATUS.NOT_REQUIRED,
        SYNC_ERROR_CODES.VALIDATION_ERROR,
        issue?.message ?? "Validasi gagal"
      );
      await SyncService.writeScreeningLog(authUser.id, result, null);
      return result;
    }

    const item = parsed.data;

    // 2. Canonical payload hash (excludes screening_id)
    const canonicalPayload: Record<string, unknown> = {
      child_id: item.child_id,
      age_months: item.age_months,
      gender: item.gender,
      height_cm: item.height_cm,
      classification: item.classification,
      screened_at: item.screened_at,
      location_source: item.location_source,
      ...(item.location_source === "GPS" && item.location
        ? { latitude: item.location.latitude, longitude: item.location.longitude }
        : {}),
      ...(item.location_source === "MANUAL"
        ? { manual_region_code: item.manual_region_code }
        : {}),
    };
    const payloadHash = hashPayload(canonicalPayload);

    // 3. Guard work region before any idempotency lookup (required to authorize access)
    if (!workRegion) {
      const result = SyncService.screeningResult(
        item.screening_id,
        RECEIPT_STATUS.REJECTED,
        PROCESSING_STATUS.NOT_REQUIRED,
        SYNC_ERROR_CODES.WORK_REGION_NOT_FOUND,
        "Wilayah kerja Nakes tidak ditemukan"
      );
      await SyncService.writeScreeningLog(authUser.id, result, payloadHash);
      return result;
    }

    // 4-8. Per-item error boundary so a transient failure never aborts the whole batch
    try {
      // 4. Idempotency check with region authorization against the owning child
      const idempotencyRecord = await screeningRepo.findIdempotencyRecord(item.screening_id);
      if (idempotencyRecord) {
        if (idempotencyRecord.assignedRegionId !== workRegion.id) {
          const result = SyncService.screeningResult(
            item.screening_id,
            RECEIPT_STATUS.REJECTED,
            PROCESSING_STATUS.NOT_REQUIRED,
            SYNC_ERROR_CODES.FORBIDDEN_REGION,
            "Profil anak berada di luar wilayah kerja Nakes"
          );
          await SyncService.writeScreeningLog(authUser.id, result, payloadHash);
          return result;
        }

        const hashMatches = idempotencyRecord.payloadHash === payloadHash;

        // GPS retry path: same hash, authorized owner, previous enqueue failed
        if (
          hashMatches &&
          idempotencyRecord.processingStatus === "FAILED" &&
          item.location_source === "GPS"
        ) {
          const retryData = await screeningRepo.findGpsForRetry(item.screening_id, workRegion.id);
          if (retryData) {
            return SyncService.retryEnqueueGps(
              item.screening_id,
              retryData.syncLogId,
              item.location!.latitude,
              item.location!.longitude
            );
          }
        }

        // Standard duplicate handling
        const receiptStatus = hashMatches ? "ALREADY_RECEIVED" as const : "CONFLICT" as const;
        const result = SyncService.screeningResult(
          item.screening_id,
          receiptStatus,
          hashMatches
            ? (idempotencyRecord.processingStatus as ScreeningItemResult["processing_status"])
            : "NOT_REQUIRED",
          null,
          null
        );
        await SyncService.writeScreeningLog(authUser.id, result, payloadHash);
        return result;
      }

      // 5. Independent child validation: existence -> region -> ACTIVE status
      //    Checking region before status prevents leaking status of children in other regions.
      const child = await childRepo.findChildForValidation(item.child_id);
      if (!child) {
        const result = SyncService.screeningResult(
          item.screening_id,
          RECEIPT_STATUS.REJECTED,
          PROCESSING_STATUS.NOT_REQUIRED,
          SYNC_ERROR_CODES.CHILD_NOT_FOUND,
          "Child tidak ditemukan"
        );
        await SyncService.writeScreeningLog(authUser.id, result, payloadHash);
        return result;
      }
      if (child.assignedRegionId !== workRegion.id) {
        const result = SyncService.screeningResult(
          item.screening_id,
          RECEIPT_STATUS.REJECTED,
          PROCESSING_STATUS.NOT_REQUIRED,
          SYNC_ERROR_CODES.FORBIDDEN_REGION,
          "Profil anak berada di luar wilayah kerja Nakes"
        );
        await SyncService.writeScreeningLog(authUser.id, result, payloadHash);
        return result;
      }
      if (child.recordStatus === RECORD_STATUS.INACTIVE) {
        const result = SyncService.screeningResult(
          item.screening_id,
          RECEIPT_STATUS.REJECTED,
          PROCESSING_STATUS.NOT_REQUIRED,
          SYNC_ERROR_CODES.CHILD_INACTIVE,
          "Child tidak aktif"
        );
        await SyncService.writeScreeningLog(authUser.id, result, payloadHash);
        return result;
      }

      // 6. MANUAL: validate region
      let manualRegionId: string | undefined;
      if (item.location_source === "MANUAL") {
        const region = await regionRepo.findByCode(item.manual_region_code!);
        if (!region || region.regionLevel !== "VILLAGE" || region.regionCode !== workRegion.regionCode) {
          const result = SyncService.screeningResult(
            item.screening_id,
            RECEIPT_STATUS.REJECTED,
            PROCESSING_STATUS.NOT_REQUIRED,
            SYNC_ERROR_CODES.MANUAL_REGION_MISMATCH,
            !region
              ? "Kode wilayah manual tidak ditemukan"
              : region.regionLevel !== "VILLAGE"
                ? "Wilayah manual harus berlevel VILLAGE"
                : "Wilayah manual tidak sesuai wilayah kerja Nakes"
          );
          await SyncService.writeScreeningLog(authUser.id, result, payloadHash);
          return result;
        }

        manualRegionId = region.id;
      }

      // 7. Insert screening + SyncLog atomically
      const syncLogId = crypto.randomUUID();
      const initialProcessingStatus: "NOT_REQUIRED" | "PENDING" =
        item.location_source === "GPS" ? "PENDING" : "NOT_REQUIRED";

      const insertInput = item.location_source === "MANUAL"
        ? {
            screeningId: item.screening_id,
            childId: item.child_id,
            createdByUserId: authUser.id,
            ageMonths: item.age_months,
            gender: item.gender,
            heightCm: item.height_cm,
            classification: item.classification,
            screenedAt: new Date(item.screened_at),
            locationSource: "MANUAL" as const,
            manualRegionId: manualRegionId!,
            resolvedRegionId: manualRegionId!,
          }
        : {
            screeningId: item.screening_id,
            childId: item.child_id,
            createdByUserId: authUser.id,
            ageMonths: item.age_months,
            gender: item.gender,
            heightCm: item.height_cm,
            classification: item.classification,
            screenedAt: new Date(item.screened_at),
            locationSource: "GPS" as const,
            latitude: item.location!.latitude,
            longitude: item.location!.longitude,
          };

      const insertResult = await screeningRepo.insertScreening(insertInput, {
        syncLogId,
        submittedByUserId: authUser.id,
        payloadHash,
        processingStatus: initialProcessingStatus,
        authorizedRegionId: workRegion.id,
      });

      // Handle race-condition outcomes from insertScreening
      if (insertResult.status === "FORBIDDEN_REGION") {
        const result = SyncService.screeningResult(
          item.screening_id,
          RECEIPT_STATUS.REJECTED,
          PROCESSING_STATUS.NOT_REQUIRED,
          SYNC_ERROR_CODES.FORBIDDEN_REGION,
          "Profil anak berada di luar wilayah kerja Nakes"
        );
        await SyncService.writeScreeningLog(authUser.id, result, payloadHash);
        return result;
      }
      if (insertResult.status === "ALREADY_RECEIVED") {
        return SyncService.screeningResult(
          item.screening_id,
          "ALREADY_RECEIVED",
          insertResult.processingStatus as ScreeningItemResult["processing_status"],
          null,
          null
        );
      }
      if (insertResult.status === "CONFLICT") {
        return SyncService.screeningResult(
          item.screening_id,
          "CONFLICT",
          "NOT_REQUIRED",
          null,
          null
        );
      }

      // 8. GPS: enqueue after commit — SyncLog already written atomically above
      if (item.location_source === "GPS") {
        return SyncService.enqueueGps(
          item.screening_id,
          syncLogId,
          item.location!.latitude,
          item.location!.longitude
        );
      }

      // MANUAL: fully resolved, no enqueue needed
      return SyncService.screeningResult(
        item.screening_id,
        "ACCEPTED",
        "NOT_REQUIRED",
        null,
        null
      );
    } catch {
      const result = SyncService.screeningResult(
        item.screening_id,
        RECEIPT_STATUS.REJECTED,
        PROCESSING_STATUS.NOT_REQUIRED,
        SYNC_ERROR_CODES.SERVER_ERROR,
        "Terjadi kesalahan saat memproses screening"
      );
      await SyncService.writeScreeningLog(authUser.id, result, payloadHash);
      return result;
    }
  }

  // ─── GPS enqueue ─────────────────────────────────────────────────────────

  private static async enqueueGps(
    screeningId: string,
    syncLogId: string,
    latitude: number,
    longitude: number
  ): Promise<ScreeningItemResult> {
    try {

      // Deterministic jobId prevents duplicate queue entries if two requests
      // race to enqueue the same screening — BullMQ silently drops the second.
      await regionResolutionQueue.add(
        "resolve",
        { screeningId, syncLogId, latitude, longitude },
        { jobId: `gps-${screeningId}`, ...REGION_RESOLUTION_JOB_OPTIONS }
      );
      return SyncService.screeningResult(screeningId, "ACCEPTED", "PENDING", null, null);
    } catch {
      await SyncService.handleEnqueueFailure(screeningId, syncLogId);
      return SyncService.screeningResult(
        screeningId,
        RECEIPT_STATUS.ACCEPTED,
        PROCESSING_STATUS.FAILED,
        SYNC_ERROR_CODES.QUEUE_ENQUEUE_FAILED,
        null
      );
    }
  }

  /**
   * Re-enqueues a GPS screening that previously had a failed enqueue.
   * Uses the original syncLogId so the worker updates the correct SyncLog row.
   *
   * Before adding, checks whether a job with the same deterministic jobId still
   * exists in Redis in a completed or failed state — if so, removes it first.
   * This is necessary because BullMQ treats an existing jobIdKey (even for
   * finished jobs) as a duplicate and silently skips the add, meaning the retry
   * would never actually be processed.
   *
   * Jobs in waiting or active state are left untouched — they will be processed
   * by the worker without needing a re-add.
   *
   * Does NOT insert a new Screening row.
   */
  private static async retryEnqueueGps(
    screeningId: string,
    syncLogId: string,
    latitude: number,
    longitude: number
  ): Promise<ScreeningItemResult> {
    const deterministicJobId = `gps-${screeningId}`;

    try {

      // If a finished (completed or failed) job still occupies this jobId in
      // Redis, remove it so the new add is not silently dropped as a duplicate.
      const existingJob = await regionResolutionQueue.getJob(deterministicJobId);
      if (existingJob) {
        const state = await existingJob.getState();
        if (state === "completed" || state === "failed") {
          await existingJob.remove();
        } else if (state === "active" || state === "waiting" || state === "delayed") {

          // A live job already exists — it will be processed, treat as PENDING
          return SyncService.screeningResult(screeningId, "ACCEPTED", "PENDING", null, null);
        }
        // "unknown" state means the key is gone — safe to proceed
      }

      await regionResolutionQueue.add(
        "resolve",
        { screeningId, syncLogId, latitude, longitude },
        { jobId: deterministicJobId, ...REGION_RESOLUTION_JOB_OPTIONS }
      );

      // Reset SyncLog from FAILED to PENDING
      await syncLogRepo.updateProcessingStatus(syncLogId, "PENDING", null);

      // Reset region_resolution_status on the screening row (best-effort)
      try {
        const { prisma } = await import("@/src/lib/prisma");
        await prisma.$executeRaw`
          UPDATE screenings
          SET region_resolution_status = 'PENDING'::"region_resolution_status"
          WHERE screening_id = ${screeningId}::uuid
        `;
      } catch {
        // Best-effort: SyncLog already updated, worker will handle resolution
      }

      return SyncService.screeningResult(screeningId, "ACCEPTED", "PENDING", null, null);
    } catch {

      // Retry failed — keep existing FAILED status, do not create a new SyncLog
      return SyncService.screeningResult(
        screeningId,
        RECEIPT_STATUS.ACCEPTED,
        PROCESSING_STATUS.FAILED,
        SYNC_ERROR_CODES.QUEUE_ENQUEUE_FAILED,
        null
      );
    }
  }

  private static async handleEnqueueFailure(
    screeningId: string,
    syncLogId: string
  ): Promise<void> {
    
    // Update regionResolutionStatus on the screening row to FAILED
    try {
      const { prisma } = await import("@/src/lib/prisma");
      await prisma.$executeRaw`
        UPDATE screenings
        SET region_resolution_status = 'FAILED'::"region_resolution_status"
        WHERE screening_id = ${screeningId}::uuid
      `;
    } catch {
      // Best-effort — log update below is more important for idempotency
    }

    // Update the SyncLog row to reflect FAILED processing
    try {
      await syncLogRepo.updateProcessingStatus(
        syncLogId,
        PROCESSING_STATUS.FAILED,
        SYNC_ERROR_CODES.QUEUE_ENQUEUE_FAILED
      );
    } catch {
      // Best-effort
    }
  }

  // ─── SyncLog writers ─────────────────────────────────────────────────────

  /** Writes a SyncLog row for a child profile result. Fire-and-forget on failure. */
  private static async writeChildLog(
    submittedByUserId: string,
    result: ChildItemResult,
    payloadHash: string | null
  ): Promise<void> {
    // Only link childId FK when the row is guaranteed to exist for result.entity_id.
    // IDEMPOTENCY_CONFLICT may reference a non-existent or different child_id.
    const canLinkChild =
      result.receipt_status === RECEIPT_STATUS.ACCEPTED ||
      result.receipt_status === RECEIPT_STATUS.ALREADY_RECEIVED ||
      (result.receipt_status === RECEIPT_STATUS.CONFLICT &&
        result.error_code === SYNC_ERROR_CODES.VERSION_CONFLICT);

    try {
      await syncLogRepo.createLog({
        syncLogId: crypto.randomUUID(),
        submittedByUserId,
        entityType: "CHILD",
        requestEntityId: result.entity_id || result.change_id,
        changeId: result.change_id || null,
        payloadHash,
        childId: canLinkChild ? (result.entity_id || null) : null,
        receiptStatus: result.receipt_status,
        processingStatus: result.processing_status,
        errorCode: result.error_code,
        errorMessage: result.error_message,
      });
    } catch (err) {
      // Technical metadata only — never log payload, child PII, or server_record
      console.error("[SyncService.writeChildLog]", {
        entityType: "CHILD",
        receiptStatus: result.receipt_status,
        errorCode: result.error_code,
        errorName: err instanceof Error ? err.name : "UnknownError",
      });
    }
  }

  /**
   * Writes a SyncLog row for a screening result.
   * Not called for INSERTED screenings — their log is written atomically in
   * the repository transaction. Called only for non-insert outcomes (REJECTED,
   * CONFLICT, ALREADY_RECEIVED from pre-insert idempotency check).
   *
   * childId is always NULL: the check constraint sync_logs_entity_reference_check
   * requires child_id IS NULL when entity_type = SCREENING.
   */
  private static async writeScreeningLog(
    submittedByUserId: string,
    result: ScreeningItemResult,
    payloadHash: string | null
  ): Promise<void> {
    try {
      await syncLogRepo.createLog({
        syncLogId: crypto.randomUUID(),
        submittedByUserId,
        entityType: "SCREENING",
        requestEntityId: result.entity_id,
        payloadHash,
        screeningId: result.receipt_status !== "REJECTED" ? result.entity_id : null,
        childId: null,
        receiptStatus: result.receipt_status,
        processingStatus: result.processing_status,
        errorCode: result.error_code,
        errorMessage: result.error_message,
      });
    } catch {
      // SyncLog write failure must not change the screening result
    }
  }

  // ─── Result builders ─────────────────────────────────────────────────────

  private static childResult(
    entityId: string,
    changeId: string,
    receiptStatus: ChildItemResult["receipt_status"],
    errorCode: string | null,
    errorMessage: string | null,
    serverVersion: number | null = null,
    serverRecord: ChildServerRecord | null = null
  ): ChildItemResult {
    return {
      entity_id: entityId,
      change_id: changeId,
      receipt_status: receiptStatus,
      processing_status: PROCESSING_STATUS.NOT_REQUIRED,
      error_code: errorCode,
      error_message: errorMessage,
      server_version: serverVersion,
      server_record: serverRecord,
    };
  }

  private static screeningResult(
    entityId: string,
    receiptStatus: ScreeningItemResult["receipt_status"],
    processingStatus: ScreeningItemResult["processing_status"],
    errorCode: string | null,
    errorMessage: string | null
  ): ScreeningItemResult {
    return {
      entity_id: entityId,
      receipt_status: receiptStatus,
      processing_status: processingStatus,
      error_code: errorCode,
      error_message: errorMessage,
    };
  }
}
