import { Queue } from "bullmq";
import { redisQueue } from "@/src/lib/redis";

export type RegionResolutionJob = {
  screeningId: string;
  syncLogId: string;
  latitude: number;
  longitude: number;
};

// Default job options applied to every enqueued region-resolution job.
// attempts = 3 total (initial + 2 retries), exponential backoff starting at 1 s.
export const REGION_RESOLUTION_JOB_OPTIONS = {
  attempts: 3,
  backoff: {
    type: "exponential" as const,
    delay: 1000,
  },
} as const;

export const regionResolutionQueue = new Queue<RegionResolutionJob>(
  "region-resolution",
  { connection: redisQueue }
);
