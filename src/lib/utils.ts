import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { Prisma } from "@/src/generated/prisma/client";
import crypto from "crypto";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(date: string | Date) {
  if (!date) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(date));
}

export function formatDateLong(date: string | Date) {
  if (!date) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(date));
}

export function truncateText(text: string, maxLen = 100): string {
  if (!text || text.length <= maxLen) return text;
  return text.slice(0, maxLen - 3) + "...";
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat("id-ID").format(value);
}

/** Stable SHA-256 hash of a canonical payload (sorted keys, no undefined). */
export function hashPayload(payload: Record<string, unknown>): string {
  const canonical = JSON.stringify(payload, Object.keys(payload).sort());
  return crypto.createHash("sha256").update(canonical).digest("hex");
}

/** Returns true if the error is a Prisma unique-constraint violation (P2002). */
export function isUniqueViolation(err: unknown): boolean {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002"
  );
}

/** Normalized Prisma P2002 metadata (modelName + target columns/constraint). */
export type UniqueViolationMeta = {
  modelName: string | null;
  targets: string[];
};

export function parseUniqueViolation(err: unknown): UniqueViolationMeta {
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
