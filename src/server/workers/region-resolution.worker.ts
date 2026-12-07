import { Worker } from "bullmq";
import { redisWorker } from "@/src/lib/redis";
import {
  SpatialRepository,
  ScreeningRepository,
  SyncLogRepository,
} from "@/src/server/repositories";
import type { RegionResolutionJob } from "@/src/server/queues/region-resolution.queue";

const screeningRepo = new ScreeningRepository();
const syncLogRepo = new SyncLogRepository();

// ─── Job handler ─────────────────────────────────────────────────────────────

async function processRegionResolution(
  screeningId: string,
  syncLogId: string,
  latitude: number,
  longitude: number
): Promise<void> {
  // 1. Mark PROCESSING + timestamp
  await syncLogRepo.markProcessing(syncLogId);

  let resolved;
  try {
    // 2. Point-in-polygon against VILLAGE boundaries
    resolved = await SpatialRepository.resolveRegion(latitude, longitude);
  } catch (err) {
    // Spatial query failed — mark FAILED on both and rethrow for BullMQ retry
    const message = err instanceof Error ? err.message : "Spatial query error";
    await Promise.allSettled([
      screeningRepo.markRegionFailed(screeningId),
      syncLogRepo.markFailed(syncLogId, "WORKER_PROCESSING_FAILED", message),
    ]);
    throw err;
  }

  if (resolved) {
    // 3a. RESOLVED: persist FK and status
    const updated = await screeningRepo.applyResolvedRegion(screeningId, resolved.id);
    if (!updated) {
      // Screening row gone — do not retry (row will not reappear)
      await syncLogRepo.markFailed(
        syncLogId,
        "WORKER_PROCESSING_FAILED",
        `Screening ${screeningId} not found during RESOLVED update`
      );
      return;
    }
    await syncLogRepo.markCompleted(syncLogId);
  } else {
    // 3b. UNRESOLVED: valid business outcome, not an error
    const updated = await screeningRepo.markRegionUnresolved(screeningId);
    if (!updated) {
      await syncLogRepo.markFailed(
        syncLogId,
        "WORKER_PROCESSING_FAILED",
        `Screening ${screeningId} not found during UNRESOLVED update`
      );
      return;
    }
    // errorCode captures the domain outcome without marking the job as FAILED
    await syncLogRepo.markCompleted(syncLogId, "REGION_UNRESOLVED");
  }
}

// ─── Worker ──────────────────────────────────────────────────────────────────

export const regionResolutionWorker = new Worker<RegionResolutionJob>(
  "region-resolution",
  async (job) => {
    const { screeningId, syncLogId, latitude, longitude } = job.data;
    await processRegionResolution(screeningId, syncLogId, latitude, longitude);
  },
  { connection: redisWorker, concurrency: 5 }
);

// ─── Event listeners ─────────────────────────────────────────────────────────

regionResolutionWorker.on("error", (err) => {
  console.error("[worker:region-resolution] Worker error:", err);
});

regionResolutionWorker.on("failed", async (job, err) => {
  if (!job) return;

  const { screeningId, syncLogId } = job.data;
  const isLastAttempt = job.attemptsMade >= (job.opts.attempts ?? 1);

  if (!isLastAttempt) {
    // Will be retried — no terminal action needed
    console.error(
      `[worker:region-resolution] Job ${job.id} failed (attempt ${job.attemptsMade}/${job.opts.attempts ?? 1}):`,
      err.message
    );
    return;
  }

  // ── Terminal attempt: best-effort finalization ────────────────────────────
  // The handler may have already written a valid final status. Check Screening
  // to decide how to close out the SyncLog:
  //
  // - RESOLVED / UNRESOLVED → domain result is valid; finalize SyncLog as
  //   COMPLETED so monitoring reflects the actual outcome, not a spurious
  //   failure. Never overwrite a valid domain result with FAILED.
  // - PENDING / FAILED / null → Screening not yet resolved; mark both FAILED.
  try {
    const currentStatus = await screeningRepo.findRegionResolutionStatus(screeningId);

    if (currentStatus === "RESOLVED" || currentStatus === "UNRESOLVED") {
      // Screening domain result is valid — finalize SyncLog as COMPLETED.
      // errorCode captures the domain outcome for UNRESOLVED case.
      const errorCode = currentStatus === "UNRESOLVED" ? "REGION_UNRESOLVED" : null;
      await syncLogRepo.markCompleted(syncLogId, errorCode);
    } else if (currentStatus === null) {
      // Screening row not found — finalize SyncLog only
      await syncLogRepo.markFailed(
        syncLogId,
        "WORKER_PROCESSING_FAILED",
        `Screening ${screeningId} not found at terminal attempt`
      );
    } else {
      // PENDING or FAILED — Screening not yet in a valid terminal state
      await Promise.allSettled([
        screeningRepo.markRegionFailed(screeningId),
        syncLogRepo.markFailed(
          syncLogId,
          "WORKER_PROCESSING_FAILED",
          err.message || "Job exceeded max attempts"
        ),
      ]);
    }
  } catch (finalErr) {
    // Best-effort only — a failure here must not produce an unhandled rejection
    console.error(
      `[worker:region-resolution] Terminal finalization failed for job ${job.id}:`,
      finalErr
    );
  }
});

// ─── Graceful shutdown ───────────────────────────────────────────────────────

async function shutdown(signal: string): Promise<void> {
  console.error(`[worker:region-resolution] ${signal} received — closing worker...`);
  try {
    // close() stops accepting new jobs and waits for active jobs to finish
    await regionResolutionWorker.close();
    console.error("[worker:region-resolution] Worker closed.");
  } catch (err) {
    console.error("[worker:region-resolution] Error during close:", err);
  }
  process.exit(0);
}

process.on("SIGTERM", () => { void shutdown("SIGTERM"); });
process.on("SIGINT",  () => { void shutdown("SIGINT"); });
