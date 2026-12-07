import Redis from "ioredis";

const globalForRedis = globalThis as unknown as {
  redisQueue: Redis | undefined;
  redisWorker: Redis | undefined;
};

function createRedisClient(opts: { forWorker: boolean }): Redis {
  const url = process.env.REDIS_URL || "redis://localhost:6379";

  const client = new Redis(url, {
    // Worker connections must retry indefinitely (BullMQ requirement).
    // Queue connections use maxRetriesPerRequest: 0 so enqueue calls fail fast
    // when Redis is down — the API route catch block then handles the failure
    // instead of hanging the HTTP response.
    maxRetriesPerRequest: opts.forWorker ? null : 0,
    enableReadyCheck: false,
  });

  client.on("error", (err) => {
    console.error("[Redis] Connection error:", err);
  });

  return client;
}

/** Connection for BullMQ Queue (API routes — fail fast on Redis down). */
export const redisQueue: Redis =
  globalForRedis.redisQueue ?? createRedisClient({ forWorker: false });

/** Connection for BullMQ Worker (must retry indefinitely per BullMQ docs). */
export const redisWorker: Redis =
  globalForRedis.redisWorker ?? createRedisClient({ forWorker: true });

if (process.env.NODE_ENV !== "production") {
  globalForRedis.redisQueue = redisQueue;
  globalForRedis.redisWorker = redisWorker;
}

// Keep the default export pointing to redisWorker for backward compatibility
// with any direct imports — Queue usages must be migrated to redisQueue.
export const redis = redisWorker;
