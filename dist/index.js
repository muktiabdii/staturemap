"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// node_modules/tsup/assets/cjs_shims.js
var init_cjs_shims = __esm({
  "node_modules/tsup/assets/cjs_shims.js"() {
    "use strict";
  }
});

// node_modules/dotenv/dist/index.cjs
var require_dist = __commonJS({
  "node_modules/dotenv/dist/index.cjs"(exports2, module2) {
    "use strict";
    init_cjs_shims();
    var j = (e, n) => () => {
      try {
        return n || e((n = { exports: {} }).exports, n), n.exports;
      } catch (t) {
        throw n = 0, t;
      }
    };
    var R = j((Z, N) => {
      function T(e) {
        return typeof e == "string" ? !["false", "0", "no", "off", ""].includes(e.toLowerCase()) : !!e;
      }
      function U(e = process.env) {
        let n = {};
        for (let t of ["ENCODING", "PATH", "QUIET", "DEBUG", "OVERRIDE", "FAST"]) {
          let r = e[`DOTENV_${t}`] != null ? e[`DOTENV_${t}`] : e[`DOTENV_CONFIG_${t}`];
          r != null && (n[t.toLowerCase()] = t === "ENCODING" || t === "PATH" ? r : T(r));
        }
        return n;
      }
      N.exports = { parseBoolean: T, optionsFromEnv: U };
    });
    var P = j((ee, b) => {
      var F = require("fs"), _ = require("path"), B = require("os"), { URL: L, fileURLToPath: Q } = require("url"), { parseBoolean: $, optionsFromEnv: I } = R(), G = /(?:^|^)\s*(?:export\s+)?([\w.-]+)(?:\s*=\s*?|:\s+?)(\s*'(?:\\'|[^'])*'|\s*"(?:\\"|[^"])*"|\s*`(?:\\`|[^`])*`|[^#\r\n]+)?\s*(?:#.*)?(?:$|$)/mg, y = new Uint8Array(256);
      for (let e = 48; e <= 57; e++) y[e] = 1;
      for (let e = 65; e <= 90; e++) y[e] = 1;
      for (let e = 97; e <= 122; e++) y[e] = 1;
      y[45] = 1;
      y[46] = 1;
      y[95] = 1;
      function H(e) {
        let n = {}, t = e.toString();
        t = t.replace(/\r\n?/mg, `
`);
        let r;
        for (; (r = G.exec(t)) != null; ) {
          let o = r[1], i = r[2] || "";
          i = i.trim();
          let c = i[0];
          i = i.replace(/^(['"`])([\s\S]*)\1$/mg, "$2"), c === '"' && (i = i.replace(/\\n/g, `
`), i = i.replace(/\\r/g, "\r")), n[o] = i;
        }
        return n;
      }
      function g(e) {
        return e <= 32 ? e === 32 || e >= 9 && e <= 13 : e >= 160 && (e === 160 || e === 5760 || e >= 8192 && e <= 8202 || e === 8232 || e === 8233 || e === 8239 || e === 8287 || e === 12288 || e === 65279);
      }
      function O(e) {
        return e === 10 || e === 8232 || e === 8233;
      }
      function V(e) {
        let n = {}, t = typeof e == "string" ? e : e.toString();
        t.indexOf("\r") !== -1 && (t = t.replace(/\r\n?/g, `
`));
        let r = t.length, o = 0;
        for (; o < r; ) {
          let i = t.charCodeAt(o);
          for (; o < r && g(i); ) o++, i = t.charCodeAt(o);
          if (o >= r) break;
          if (i === 35) {
            for (; o < r && !O(t.charCodeAt(o)); ) o++;
            continue;
          }
          let c = -1;
          if (i === 101 && o + 6 < r && t.charCodeAt(o + 1) === 120 && t.charCodeAt(o + 2) === 112 && t.charCodeAt(o + 3) === 111 && t.charCodeAt(o + 4) === 114 && t.charCodeAt(o + 5) === 116) {
            let u = t.charCodeAt(o + 6);
            if (g(u)) {
              let s = o + 7;
              for (; s < r && g(t.charCodeAt(s)); ) s++;
              y[t.charCodeAt(s)] && (c = o + 6, o = s);
            } else i = t.charCodeAt(o);
          }
          let E = o, p = 0;
          for (; o < r && (p = t.charCodeAt(o), y[p]); ) o++;
          if (o === E) {
            for (; o < r && !O(t.charCodeAt(o)); ) o++;
            continue;
          }
          let k = t.slice(E, o), D = o;
          if (o >= r && (p = 0), g(p)) do
            o++, p = o < r ? t.charCodeAt(o) : 0;
          while (g(p));
          if (p === 61) o++;
          else if (p === 58 && o === D && o + 1 < r && g(t.charCodeAt(o + 1))) o += 2;
          else {
            for (o = c === -1 ? D : c; o < r && !O(t.charCodeAt(o)); ) o++;
            continue;
          }
          let d = o, l = o;
          for (; l < r && g(t.charCodeAt(l)); ) l++;
          let C = t.charCodeAt(l), a, q = false;
          if (C === 39 || C === 34 || C === 96) {
            let u = t[l], s = t.indexOf(u, l + 1), f = -1, h = -1;
            for (; s !== -1; ) {
              let x = t.charCodeAt(s - 1) === 92, w = s + 1;
              for (; w < r && !O(t.charCodeAt(w)) && g(t.charCodeAt(w)); ) w++;
              if ((w === r || O(t.charCodeAt(w)) || t.charCodeAt(w) === 35) && (f = s, h = w), !x) break;
              s = t.indexOf(u, s + 1);
            }
            if (f !== -1) {
              if (a = t.slice(l + 1, f), o = h, t.charCodeAt(o) === 35) for (; o < r && !O(t.charCodeAt(o)); ) o++;
              q = true;
            }
          }
          if (!q) {
            let u = t.indexOf(`
`, d);
            u === -1 && (u = r);
            let s;
            if (r < 4096) s = t.indexOf("#", d), (s === -1 || s > u) && (s = u);
            else for (s = d; s < u && t.charCodeAt(s) !== 35; ) s++;
            let f = d, h = s;
            for (; f < h && g(t.charCodeAt(f)); ) f++;
            for (; h > f && g(t.charCodeAt(h - 1)); ) h--;
            let x = t.charCodeAt(f);
            if (a = t.slice(f, h), a.includes("\u2028") || a.includes("\u2029") ? a = a.replace(/^(['"`])([\s\S]*)\1$/mg, "$2") : h - f >= 2 && (x === 39 || x === 34 || x === 96) && t.charCodeAt(h - 1) === x && (a = t.slice(f + 1, h - 1)), o = s, s < u) for (; o < r && !O(t.charCodeAt(o)); ) o++;
          }
          C === 34 && (q || l < o) && a.indexOf("\\") !== -1 && (a = a.replace(/\\n/g, `
`).replace(/\\r/g, "\r")), n[k] = a;
        }
        return n;
      }
      function J(e, n) {
        return n && $(n.fast) ? V(e) : H(e);
      }
      function v(e) {
        console.log(`\u2506 ${e}`);
      }
      function W(e) {
        console.error(`\u25C7 ${e}`);
      }
      function S(e) {
        return e[0] === "~" ? _.join(B.homedir(), e.slice(1)) : e;
      }
      function K(e = {}) {
        let n = { ...e };
        for (let t of Object.keys(n)) n[t] === void 0 && delete n[t];
        return { ...I(), ...n };
      }
      function M(e) {
        e = K(e);
        let n = _.resolve(process.cwd(), ".env"), t = "utf8", r = process.env;
        e && e.processEnv != null && (r = e.processEnv);
        let o = $(e && e.debug);
        e && e.encoding ? t = e.encoding : o && v("no encoding is specified (UTF-8 is used by default)");
        let i = [n];
        if (e && e.path) if (!Array.isArray(e.path)) i = [S(e.path)];
        else {
          i = [];
          for (let d of e.path) i.push(S(d));
        }
        let c, E = {}, p = { fast: e.fast };
        for (let d of i) try {
          let l = A.parse(F.readFileSync(d, { encoding: t }), p);
          A.populate(E, l, e);
        } catch (l) {
          o && v(`failed to load ${d} ${l.message}`), c = l;
        }
        let k = A.populate(r, E, e), D = $(Object.prototype.hasOwnProperty.call(e, "quiet") ? e.quiet : I(r).quiet);
        if (o || !D) {
          let d = Object.keys(k).length, l = [];
          for (let C of i) try {
            let a = _.relative(process.cwd(), C instanceof L ? Q(C) : C);
            l.push(a);
          } catch (a) {
            o && v(`failed to load ${C} ${a.message}`), c = a;
          }
          W(`injected env (${d}) from ${l.join(",")}`);
        }
        return c ? { parsed: E, error: c } : { parsed: E };
      }
      function Y(e) {
        return A.configDotenv(e);
      }
      function z(e, n, t = {}) {
        let r = $(t && t.debug), o = $(t && t.override), i = {};
        if (e === null || typeof e != "object" || n === null || typeof n != "object") {
          let c = new Error("OBJECT_REQUIRED: Please check the processEnv argument being passed to populate");
          throw c.code = "OBJECT_REQUIRED", c;
        }
        for (let c of Object.keys(n)) Object.prototype.hasOwnProperty.call(e, c) ? (o === true && (e[c] = n[c], i[c] = n[c]), r && v(o === true ? `"${c}" is already defined and WAS overwritten` : `"${c}" is already defined and was NOT overwritten`)) : (e[c] = n[c], i[c] = n[c]);
        return i;
      }
      var A = { configDotenv: M, config: Y, parse: J, populate: z };
      b.exports.configDotenv = A.configDotenv;
      b.exports.config = A.config;
      b.exports.parse = A.parse;
      b.exports.populate = A.populate;
      b.exports = A;
    });
    var m = P();
    module2.exports = m;
    module2.exports.config = m.config;
    module2.exports.configDotenv = m.configDotenv;
    module2.exports.parse = m.parse;
    module2.exports.populate = m.populate;
  }
});

// node_modules/dotenv/dist/config.cjs
var require_config = __commonJS({
  "node_modules/dotenv/dist/config.cjs"() {
    "use strict";
    init_cjs_shims();
    var dotenv = require_dist();
    var quiet = process.env.DOTENV_QUIET != null ? process.env.DOTENV_QUIET : process.env.DOTENV_CONFIG_QUIET;
    dotenv.config({ quiet: quiet != null ? quiet : true });
  }
});

// src/server/workers/index.ts
init_cjs_shims();
var import_config = __toESM(require_config());

// src/server/workers/region-resolution.worker.ts
init_cjs_shims();
var import_bullmq = require("bullmq");

// src/lib/redis.ts
init_cjs_shims();
var import_ioredis = __toESM(require("ioredis"));
var globalForRedis = globalThis;
function createRedisClient(opts) {
  const url = process.env.REDIS_URL || "redis://localhost:6379";
  const client = new import_ioredis.default(url, {
    // Worker connections must retry indefinitely (BullMQ requirement).
    // Queue connections use maxRetriesPerRequest: 0 so enqueue calls fail fast
    // when Redis is down — the API route catch block then handles the failure
    // instead of hanging the HTTP response.
    maxRetriesPerRequest: opts.forWorker ? null : 0,
    enableReadyCheck: false
  });
  client.on("error", (err) => {
    console.error("[Redis] Connection error:", err);
  });
  return client;
}
var redisQueue = globalForRedis.redisQueue ?? createRedisClient({ forWorker: false });
var redisWorker = globalForRedis.redisWorker ?? createRedisClient({ forWorker: true });
if (process.env.NODE_ENV !== "production") {
  globalForRedis.redisQueue = redisQueue;
  globalForRedis.redisWorker = redisWorker;
}

// src/server/repositories/index.ts
init_cjs_shims();

// src/server/repositories/user/user.repository.ts
init_cjs_shims();

// src/server/repositories/base.repository.ts
init_cjs_shims();

// src/lib/prisma.ts
init_cjs_shims();
var import_client = require("../src/generated/prisma/client");
var globalForPrisma = globalThis;
var prisma = globalForPrisma.prisma ?? new import_client.PrismaClient({
  log: process.env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"]
});
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

// src/server/repositories/base.repository.ts
var BaseRepository = class {
  get prisma() {
    return prisma;
  }
  get model() {
    return this.prisma[this.modelName];
  }
  async findMany(options) {
    const { page, limit, sort, where = {}, include, select } = options;
    const queryOptions = {
      where,
      orderBy: sort || { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit
    };
    if (include) queryOptions.include = include;
    if (select) queryOptions.select = select;
    const [data, total] = await Promise.all([
      this.model.findMany(queryOptions),
      this.model.count({ where })
    ]);
    return { data, total, page, limit };
  }
  async findAll(options = {}) {
    const { where = {}, include, select, orderBy } = options;
    const queryOptions = { where };
    if (include) queryOptions.include = include;
    if (select) queryOptions.select = select;
    if (orderBy) queryOptions.orderBy = orderBy;
    return this.model.findMany(queryOptions);
  }
  async findById(id, options = {}) {
    const queryOptions = {
      where: { id }
    };
    if (options.include) queryOptions.include = options.include;
    if (options.select) queryOptions.select = options.select;
    return this.model.findUnique(queryOptions);
  }
  async findFirst(where, options = {}) {
    const queryOptions = { where };
    if (options.include) queryOptions.include = options.include;
    if (options.select) queryOptions.select = options.select;
    return this.model.findFirst(queryOptions);
  }
  async create(data, options = {}) {
    const queryOptions = { data };
    if (options.include) queryOptions.include = options.include;
    return this.model.create(queryOptions);
  }
  async update(id, data, options = {}) {
    const queryOptions = {
      where: { id },
      data
    };
    if (options.include) queryOptions.include = options.include;
    return this.model.update(queryOptions);
  }
  async delete(id) {
    return this.model.delete({
      where: { id }
    });
  }
  async count(where = {}) {
    return this.model.count({ where });
  }
  async upsert(where, create, update) {
    return this.model.upsert({ where, create, update });
  }
};

// src/server/repositories/region/region.repository.ts
init_cjs_shims();

// src/server/repositories/child/child.repository.ts
init_cjs_shims();

// src/lib/utils.ts
init_cjs_shims();
var import_clsx = require("clsx");
var import_tailwind_merge = require("tailwind-merge");
var import_client2 = require("../src/generated/prisma/client");
function isUniqueViolation(err) {
  return err instanceof import_client2.Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

// src/server/repositories/screening/screening.repository.ts
init_cjs_shims();
var ScreeningRepository = class extends BaseRepository {
  constructor() {
    super(...arguments);
    this.modelName = "screening";
  }
  /**
   * Returns RESOLVED screening counts grouped by resolved_region_id and
   * classification. Only VILLAGE-level regions are used as the grouping key
   * because resolvedRegionId always points to a VILLAGE (GPS resolution and
   * MANUAL both resolve to VILLAGE level per domain-rules §5).
   *
   * Server-side rollup to higher levels is done by MapService using the
   * region tree; this method only reads raw VILLAGE-level counts.
   */
  async getAggregationByVillage() {
    const groups = await prisma.screening.groupBy({
      by: ["resolvedRegionId", "classification"],
      where: {
        regionResolutionStatus: "RESOLVED",
        resolvedRegionId: { not: null }
      },
      _count: { screeningId: true }
    });
    return groups.filter((g) => g.resolvedRegionId !== null).map((g) => ({
      resolvedRegionId: g.resolvedRegionId,
      classification: g.classification,
      count: g._count.screeningId
    }));
  }
  /**
   * Returns aggregate statistics for Admin dashboard.
   *
   * - total_screenings: all screenings regardless of resolution status.
   * - resolved_screenings: only RESOLVED (the ones that count for maps).
   * - classification: distribution over RESOLVED screenings only.
   * - total/active/inactive children: counts from the children table.
   *
   * Filters (all optional):
   * - resolvedRegionIds: pre-computed set of region UUIDs; filters by
   *   resolvedRegionId IN (...) for resolved stats, and assignedRegionId IN (...)
   *   for child stats.
   * - from / to: screened_at range filter, applied to all screening counts.
   *
   * Child counts use assignedRegionId which is set to the Nakes's work region
   * at the time of creation — this is the best available regional association
   * for children (there is no "region filter" on the child itself).
   */
  async getAdminStats(filter) {
    const dateWhere = {
      ...filter.from ? { gte: filter.from } : {},
      ...filter.to ? { lte: filter.to } : {}
    };
    const hasDateFilter = Object.keys(dateWhere).length > 0;
    const hasRegionFilter = filter.resolvedRegionIds && filter.resolvedRegionIds.length > 0;
    const baseScreeningWhere = {};
    if (hasDateFilter) baseScreeningWhere.screenedAt = dateWhere;
    const resolvedScreeningWhere = {
      ...baseScreeningWhere,
      regionResolutionStatus: "RESOLVED"
    };
    if (hasRegionFilter) {
      resolvedScreeningWhere.resolvedRegionId = { in: filter.resolvedRegionIds };
    }
    const totalScreeningWhere = hasRegionFilter ? resolvedScreeningWhere : baseScreeningWhere;
    const childWhere = {};
    if (hasRegionFilter) {
      childWhere.assignedRegionId = { in: filter.resolvedRegionIds };
    }
    const [
      totalScreenings,
      classificationGroups,
      totalChildren,
      activeChildren
    ] = await Promise.all([
      prisma.screening.count({ where: totalScreeningWhere }),
      prisma.screening.groupBy({
        by: ["classification"],
        where: resolvedScreeningWhere,
        _count: { screeningId: true }
      }),
      prisma.child.count({ where: childWhere }),
      prisma.child.count({ where: { ...childWhere, recordStatus: "ACTIVE" } })
    ]);
    const resolvedScreenings = classificationGroups.reduce(
      (sum, g) => sum + g._count.screeningId,
      0
    );
    const classification = {};
    for (const g of classificationGroups) {
      classification[g.classification] = g._count.screeningId;
    }
    return {
      total_screenings: totalScreenings,
      resolved_screenings: resolvedScreenings,
      classification,
      total_children: totalChildren,
      active_children: activeChildren,
      inactive_children: totalChildren - activeChildren
    };
  }
  /**
   * Looks up idempotency data for a screeningId by finding the first SyncLog
   * that was accepted for this entity (receiptStatus ACCEPTED or ALREADY_RECEIVED).
   * Returns null when no prior accepted submission exists.
   */
  async findIdempotencyRecord(screeningId) {
    const log = await prisma.syncLog.findFirst({
      where: {
        entityType: "SCREENING",
        requestEntityId: screeningId,
        receiptStatus: { in: ["ACCEPTED", "ALREADY_RECEIVED"] }
      },
      select: { payloadHash: true, receiptStatus: true, processingStatus: true, syncLogId: true },
      orderBy: { receivedAt: "asc" }
    });
    if (!log || log.payloadHash === null) return null;
    return {
      payloadHash: log.payloadHash,
      receiptStatus: log.receiptStatus,
      processingStatus: log.processingStatus,
      syncLogId: log.syncLogId
    };
  }
  /**
   * Checks whether an existing screening is GPS-sourced and had a failed enqueue,
   * returning the syncLogId of the FAILED SyncLog so the caller can retry enqueue.
   * Returns null if the screening is not GPS, or if no FAILED SyncLog exists.
   *
   * The GPS coordinates are NOT re-read from the DB here — the caller supplies them
   * from the validated payload (same hash confirmed before this call).
   */
  async findGpsForRetry(screeningId) {
    const screening = await this.model.findUnique({
      where: { screeningId },
      select: { locationSource: true }
    });
    if (!screening || screening.locationSource !== "GPS") return null;
    const failedLog = await prisma.syncLog.findFirst({
      where: {
        entityType: "SCREENING",
        requestEntityId: screeningId,
        processingStatus: "FAILED",
        errorCode: "QUEUE_ENQUEUE_FAILED"
      },
      select: { syncLogId: true },
      orderBy: { receivedAt: "desc" }
    });
    if (!failedLog) return null;
    return { syncLogId: failedLog.syncLogId };
  }
  /**
   * Returns the current regionResolutionStatus of a screening, or null when
   * the row does not exist. Used by the worker's terminal-failure handler to
   * decide whether the domain result is already final (RESOLVED/UNRESOLVED).
   */
  async findRegionResolutionStatus(screeningId) {
    const screening = await this.model.findUnique({
      where: { screeningId },
      select: { regionResolutionStatus: true }
    });
    return screening?.regionResolutionStatus ?? null;
  }
  /**
   * Saves a successful region resolution on a GPS screening: sets the
   * resolvedRegionId FK and regionResolutionStatus = RESOLVED.
   *
   * Returns false when the screening row no longer exists; true otherwise.
   * The update is unconditional on current status — deterministic jobId
   * (gps-{screeningId}) guarantees at most one active job per screening.
   */
  async applyResolvedRegion(screeningId, resolvedRegionId) {
    const result = await prisma.screening.updateMany({
      where: { screeningId },
      data: {
        resolvedRegionId,
        regionResolutionStatus: "RESOLVED"
      }
    });
    return result.count > 0;
  }
  /**
   * Marks a GPS screening as UNRESOLVED — the worker completed successfully
   * but no VILLAGE boundary contained the point.
   * Returns false when the screening row no longer exists; true otherwise.
   */
  async markRegionUnresolved(screeningId) {
    const result = await prisma.screening.updateMany({
      where: { screeningId },
      data: {
        regionResolutionStatus: "UNRESOLVED"
      }
    });
    return result.count > 0;
  }
  /**
   * Marks a GPS screening's region resolution as FAILED — the worker itself
   * failed to process the job (error_code = WORKER_PROCESSING_FAILED).
   * Returns false when the screening row no longer exists; true otherwise.
   */
  async markRegionFailed(screeningId) {
    const result = await prisma.screening.updateMany({
      where: { screeningId },
      data: {
        regionResolutionStatus: "FAILED"
      }
    });
    return result.count > 0;
  }
  /**
   * Inserts a Screening row and its initial SyncLog atomically in one transaction.
   *
   * - MANUAL: uses Prisma client create; sets resolvedRegionId and RESOLVED status.
   * - GPS: uses $executeRaw to write the geometry(Point) column; sets PENDING status.
   *
   * On P2002 (duplicate PK), looks up the existing SyncLog to determine
   * ALREADY_RECEIVED vs CONFLICT — lookup runs outside the failed transaction.
   */
  async insertScreening(input, logData) {
    const { syncLogId, submittedByUserId, payloadHash, processingStatus } = logData;
    try {
      if (input.locationSource === "MANUAL") {
        await prisma.$transaction(async (tx) => {
          await tx.screening.create({
            data: {
              screeningId: input.screeningId,
              childId: input.childId,
              createdByUserId: input.createdByUserId,
              ageMonths: input.ageMonths,
              gender: input.gender,
              heightCm: input.heightCm,
              classification: input.classification,
              screenedAt: input.screenedAt,
              locationSource: "MANUAL",
              manualRegionId: input.manualRegionId,
              resolvedRegionId: input.resolvedRegionId,
              regionResolutionStatus: "RESOLVED"
            }
          });
          await tx.syncLog.create({
            data: {
              syncLogId,
              submittedByUserId,
              entityType: "SCREENING",
              requestEntityId: input.screeningId,
              payloadHash,
              screeningId: input.screeningId,
              // childId must be NULL for entity_type=SCREENING per check constraint
              receiptStatus: "ACCEPTED",
              processingStatus
            }
          });
        });
      } else {
        await prisma.$transaction(async (tx) => {
          await tx.$executeRaw`
            INSERT INTO screenings (
              screening_id,
              child_id,
              created_by_user_id,
              age_months,
              gender,
              height_cm,
              classification,
              screened_at,
              location_source,
              location,
              manual_region_id,
              resolved_region_id,
              region_resolution_status
            ) VALUES (
              ${input.screeningId}::uuid,
              ${input.childId}::uuid,
              ${input.createdByUserId}::uuid,
              ${input.ageMonths},
              ${input.gender}::"gender",
              ${input.heightCm},
              ${input.classification}::"classification",
              ${input.screenedAt},
              'GPS'::"location_source",
              ST_SetSRID(ST_MakePoint(${input.longitude}, ${input.latitude}), 4326),
              NULL,
              NULL,
              'PENDING'::"region_resolution_status"
            )
          `;
          await tx.syncLog.create({
            data: {
              syncLogId,
              submittedByUserId,
              entityType: "SCREENING",
              requestEntityId: input.screeningId,
              payloadHash,
              screeningId: input.screeningId,
              // childId must be NULL for entity_type=SCREENING per check constraint
              receiptStatus: "ACCEPTED",
              processingStatus
            }
          });
        });
      }
      return { status: "INSERTED" };
    } catch (err) {
      if (isUniqueViolation(err)) {
        const existing = await this.findIdempotencyRecord(input.screeningId);
        if (!existing) {
          return { status: "ALREADY_RECEIVED", processingStatus: "NOT_REQUIRED" };
        }
        return existing.payloadHash === payloadHash ? { status: "ALREADY_RECEIVED", processingStatus: existing.processingStatus } : { status: "CONFLICT" };
      }
      throw err;
    }
  }
};

// src/server/repositories/sync/sync-log.repository.ts
init_cjs_shims();
var ADMIN_SYNC_LOG_SELECT = {
  syncLogId: true,
  submittedByUserId: true,
  entityType: true,
  requestEntityId: true,
  changeId: true,
  receiptStatus: true,
  processingStatus: true,
  receivedAt: true,
  processingStartedAt: true,
  processingCompletedAt: true,
  errorCode: true,
  errorMessage: true
  // payloadHash, childId, screeningId intentionally excluded — monitoring only
};
var SyncLogRepository = class extends BaseRepository {
  constructor() {
    super(...arguments);
    this.modelName = "syncLog";
  }
  /** Writes a single SyncLog row. syncLogId is caller-generated (UUID). */
  async createLog(input) {
    await prisma.syncLog.create({
      data: {
        syncLogId: input.syncLogId,
        submittedByUserId: input.submittedByUserId,
        entityType: input.entityType,
        requestEntityId: input.requestEntityId,
        changeId: input.changeId ?? null,
        payloadHash: input.payloadHash ?? null,
        childId: input.childId ?? null,
        screeningId: input.screeningId ?? null,
        receiptStatus: input.receiptStatus,
        processingStatus: input.processingStatus,
        errorCode: input.errorCode ?? null,
        errorMessage: input.errorMessage ?? null
      }
    });
  }
  /**
   * Updates processingStatus and optionally errorCode on an existing SyncLog.
   * Used to finalize GPS screening logs after enqueue.
   */
  async updateProcessingStatus(syncLogId, processingStatus, errorCode) {
    await prisma.syncLog.update({
      where: { syncLogId },
      data: {
        processingStatus,
        ...errorCode !== void 0 ? { errorCode } : {}
      }
    });
  }
  /**
   * Marks a SyncLog as PROCESSING and stamps processingStartedAt.
   * Called by the worker when it picks up a region-resolution job.
   */
  async markProcessing(syncLogId) {
    await prisma.syncLog.update({
      where: { syncLogId },
      data: {
        processingStatus: "PROCESSING",
        processingStartedAt: /* @__PURE__ */ new Date()
      }
    });
  }
  /**
   * Marks a SyncLog as COMPLETED and stamps processingCompletedAt.
   *
   * errorCode/errorMessage are optional and only used to record a non-technical
   * outcome (e.g. REGION_UNRESOLVED when no VILLAGE boundary contains the
   * GPS point) — the job itself completed without a processing error.
   */
  async markCompleted(syncLogId, errorCode, errorMessage) {
    await prisma.syncLog.update({
      where: { syncLogId },
      data: {
        processingStatus: "COMPLETED",
        processingCompletedAt: /* @__PURE__ */ new Date(),
        ...errorCode !== void 0 ? { errorCode } : {},
        ...errorMessage !== void 0 ? { errorMessage } : {}
      }
    });
  }
  /**
   * Marks a SyncLog as FAILED with the given error, stamping
   * processingCompletedAt. Used when the worker itself fails to process a job
   * (error_code = WORKER_PROCESSING_FAILED per domain-rules §6).
   */
  async markFailed(syncLogId, errorCode, errorMessage) {
    await prisma.syncLog.update({
      where: { syncLogId },
      data: {
        processingStatus: "FAILED",
        processingCompletedAt: /* @__PURE__ */ new Date(),
        errorCode,
        ...errorMessage !== void 0 ? { errorMessage } : {}
      }
    });
  }
  /**
   * Paginated SyncLog list for Admin monitoring.
   * Returns technical fields only — no payloadHash or raw entity data.
   */
  async findManyAdmin(filter, page, limit) {
    const where = {};
    if (filter.entityType) where.entityType = filter.entityType;
    if (filter.receiptStatus) where.receiptStatus = filter.receiptStatus;
    if (filter.processingStatus) where.processingStatus = filter.processingStatus;
    if (filter.submittedByUserId) where.submittedByUserId = filter.submittedByUserId;
    if (filter.from || filter.to) {
      where.receivedAt = {
        ...filter.from ? { gte: filter.from } : {},
        ...filter.to ? { lte: filter.to } : {}
      };
    }
    const [data, total] = await Promise.all([
      prisma.syncLog.findMany({
        where,
        select: ADMIN_SYNC_LOG_SELECT,
        orderBy: { receivedAt: "desc" },
        skip: (page - 1) * limit,
        take: limit
      }),
      prisma.syncLog.count({ where })
    ]);
    return {
      data,
      total
    };
  }
};

// src/server/repositories/spatial.repository.ts
init_cjs_shims();
var SpatialRepository = class {
  /**
   * Returns the VILLAGE-level region containing the point (lon, lat),
   * or null if no boundary matches.
   *
   * Deterministic tie-break: if overlapping VILLAGE boundaries contain the
   * point, the region with the lowest region_code wins (ORDER BY region_code
   * ASC LIMIT 1).
   */
  static async resolveRegion(latitude, longitude) {
    const rows = await prisma.$queryRaw`
      SELECT
        id,
        region_code AS "regionCode",
        region_name AS "regionName"
      FROM administrative_regions
      WHERE region_level = 'VILLAGE'
        AND ST_Contains(
          boundary,
          ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)
        )
      ORDER BY region_code ASC
      LIMIT 1
    `;
    return rows[0] ?? null;
  }
  /**
   * Returns screening markers for Admin map — joins screenings with child and
   * region data, extracting GPS coordinates from the geometry column.
   *
   * Filters (all optional):
   * - resolvedRegionIds: pre-computed descendant region UUIDs from region_code filter
   * - from / to: screened_at range
   * - locationSource: "GPS" | "MANUAL" | undefined (all)
   *
   * GPS coordinates are only available for GPS screenings. MANUAL screenings
   * have NULL latitude/longitude.
   * Screenings not yet RESOLVED still appear but resolved_region_code is NULL.
   *
   * Returns one row per screening. Caller is responsible for pagination
   * (offset/limit passed directly).
   */
  static async getAdminMapMarkers(filters) {
    const dateFrom = filters.from ?? null;
    const dateTo = filters.to ?? null;
    const locSrc = filters.locationSource ?? null;
    const limit = filters.limit;
    const offset = filters.offset;
    let rows;
    if (filters.resolvedRegionIds && filters.resolvedRegionIds.length > 0) {
      const regionArray = filters.resolvedRegionIds;
      rows = await prisma.$queryRaw`
        SELECT
          s.screening_id,
          s.child_id,
          s.classification::text,
          s.screened_at,
          s.location_source::text,
          s.region_resolution_status::text,
          CASE WHEN s.location_source = 'GPS'
            THEN ST_Y(s.location::geometry)
            ELSE NULL
          END AS latitude,
          CASE WHEN s.location_source = 'GPS'
            THEN ST_X(s.location::geometry)
            ELSE NULL
          END AS longitude,
          ar.region_code  AS resolved_region_code,
          ar.region_name  AS resolved_region_name
        FROM screenings s
        LEFT JOIN administrative_regions ar ON ar.id = s.resolved_region_id
        WHERE s.resolved_region_id = ANY(${regionArray}::uuid[])
          AND (${dateFrom}::timestamptz IS NULL OR s.screened_at >= ${dateFrom}::timestamptz)
          AND (${dateTo}::timestamptz IS NULL OR s.screened_at <= ${dateTo}::timestamptz)
          AND (${locSrc}::text IS NULL OR s.location_source::text = ${locSrc}::text)
        ORDER BY s.screened_at DESC
        LIMIT ${limit} OFFSET ${offset}
      `;
    } else {
      rows = await prisma.$queryRaw`
        SELECT
          s.screening_id,
          s.child_id,
          s.classification::text,
          s.screened_at,
          s.location_source::text,
          s.region_resolution_status::text,
          CASE WHEN s.location_source = 'GPS'
            THEN ST_Y(s.location::geometry)
            ELSE NULL
          END AS latitude,
          CASE WHEN s.location_source = 'GPS'
            THEN ST_X(s.location::geometry)
            ELSE NULL
          END AS longitude,
          ar.region_code  AS resolved_region_code,
          ar.region_name  AS resolved_region_name
        FROM screenings s
        LEFT JOIN administrative_regions ar ON ar.id = s.resolved_region_id
        WHERE (${dateFrom}::timestamptz IS NULL OR s.screened_at >= ${dateFrom}::timestamptz)
          AND (${dateTo}::timestamptz IS NULL OR s.screened_at <= ${dateTo}::timestamptz)
          AND (${locSrc}::text IS NULL OR s.location_source::text = ${locSrc}::text)
        ORDER BY s.screened_at DESC
        LIMIT ${limit} OFFSET ${offset}
      `;
    }
    return rows.map((r) => ({
      screening_id: r.screening_id,
      child_id: r.child_id,
      classification: r.classification,
      screened_at: r.screened_at.toISOString(),
      location_source: r.location_source,
      region_resolution_status: r.region_resolution_status,
      latitude: r.latitude ?? null,
      longitude: r.longitude ?? null,
      resolved_region_code: r.resolved_region_code ?? null,
      resolved_region_name: r.resolved_region_name ?? null
    }));
  }
  /**
   * Counts screenings matching the same filters as getAdminMapMarkers.
   * Used to compute pagination metadata.
   */
  static async countAdminMapMarkers(filters) {
    const dateFrom = filters.from ?? null;
    const dateTo = filters.to ?? null;
    const locSrc = filters.locationSource ?? null;
    let result;
    if (filters.resolvedRegionIds && filters.resolvedRegionIds.length > 0) {
      const regionArray = filters.resolvedRegionIds;
      result = await prisma.$queryRaw`
        SELECT COUNT(*)::bigint AS count
        FROM screenings s
        WHERE s.resolved_region_id = ANY(${regionArray}::uuid[])
          AND (${dateFrom}::timestamptz IS NULL OR s.screened_at >= ${dateFrom}::timestamptz)
          AND (${dateTo}::timestamptz IS NULL OR s.screened_at <= ${dateTo}::timestamptz)
          AND (${locSrc}::text IS NULL OR s.location_source::text = ${locSrc}::text)
      `;
    } else {
      result = await prisma.$queryRaw`
        SELECT COUNT(*)::bigint AS count
        FROM screenings s
        WHERE (${dateFrom}::timestamptz IS NULL OR s.screened_at >= ${dateFrom}::timestamptz)
          AND (${dateTo}::timestamptz IS NULL OR s.screened_at <= ${dateTo}::timestamptz)
          AND (${locSrc}::text IS NULL OR s.location_source::text = ${locSrc}::text)
      `;
    }
    return Number(result[0]?.count ?? 0);
  }
};

// src/server/workers/region-resolution.worker.ts
var screeningRepo = new ScreeningRepository();
var syncLogRepo = new SyncLogRepository();
async function processRegionResolution(screeningId, syncLogId, latitude, longitude) {
  await syncLogRepo.markProcessing(syncLogId);
  let resolved;
  try {
    resolved = await SpatialRepository.resolveRegion(latitude, longitude);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Spatial query error";
    await Promise.allSettled([
      screeningRepo.markRegionFailed(screeningId),
      syncLogRepo.markFailed(syncLogId, "WORKER_PROCESSING_FAILED", message)
    ]);
    throw err;
  }
  if (resolved) {
    const updated = await screeningRepo.applyResolvedRegion(screeningId, resolved.id);
    if (!updated) {
      await syncLogRepo.markFailed(
        syncLogId,
        "WORKER_PROCESSING_FAILED",
        `Screening ${screeningId} not found during RESOLVED update`
      );
      return;
    }
    await syncLogRepo.markCompleted(syncLogId);
  } else {
    const updated = await screeningRepo.markRegionUnresolved(screeningId);
    if (!updated) {
      await syncLogRepo.markFailed(
        syncLogId,
        "WORKER_PROCESSING_FAILED",
        `Screening ${screeningId} not found during UNRESOLVED update`
      );
      return;
    }
    await syncLogRepo.markCompleted(syncLogId, "REGION_UNRESOLVED");
  }
}
var regionResolutionWorker = new import_bullmq.Worker(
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
regionResolutionWorker.on("failed", async (job, err) => {
  if (!job) return;
  const { screeningId, syncLogId } = job.data;
  const isLastAttempt = job.attemptsMade >= (job.opts.attempts ?? 1);
  if (!isLastAttempt) {
    console.error(
      `[worker:region-resolution] Job ${job.id} failed (attempt ${job.attemptsMade}/${job.opts.attempts ?? 1}):`,
      err.message
    );
    return;
  }
  try {
    const currentStatus = await screeningRepo.findRegionResolutionStatus(screeningId);
    if (currentStatus === "RESOLVED" || currentStatus === "UNRESOLVED") {
      const errorCode = currentStatus === "UNRESOLVED" ? "REGION_UNRESOLVED" : null;
      await syncLogRepo.markCompleted(syncLogId, errorCode);
    } else if (currentStatus === null) {
      await syncLogRepo.markFailed(
        syncLogId,
        "WORKER_PROCESSING_FAILED",
        `Screening ${screeningId} not found at terminal attempt`
      );
    } else {
      await Promise.allSettled([
        screeningRepo.markRegionFailed(screeningId),
        syncLogRepo.markFailed(
          syncLogId,
          "WORKER_PROCESSING_FAILED",
          err.message || "Job exceeded max attempts"
        )
      ]);
    }
  } catch (finalErr) {
    console.error(
      `[worker:region-resolution] Terminal finalization failed for job ${job.id}:`,
      finalErr
    );
  }
});
async function shutdown(signal) {
  console.error(`[worker:region-resolution] ${signal} received \u2014 closing worker...`);
  try {
    await regionResolutionWorker.close();
    console.error("[worker:region-resolution] Worker closed.");
  } catch (err) {
    console.error("[worker:region-resolution] Error during close:", err);
  }
  process.exit(0);
}
process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});
process.on("SIGINT", () => {
  void shutdown("SIGINT");
});

// src/server/workers/index.ts
console.error("[worker] BullMQ workers started");
