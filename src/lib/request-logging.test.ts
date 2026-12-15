import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/src/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { logger } from "@/src/lib/logger";
import { withRequestLogging } from "@/src/lib/request-logging";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("withRequestLogging", () => {
  it("logs successful requests without query values and returns a request ID", async () => {
    const handler = vi.fn(async () => Response.json({ ok: true }));
    const request = new NextRequest(
      "http://localhost/api/v1/test?search=private-value"
    );

    const response = await withRequestLogging(handler)(request);

    expect(response.status).toBe(200);
    expect(response.headers.get("x-request-id")).toMatch(
      /^[0-9a-f-]{36}$/
    );
    expect(logger.info).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "GET",
        path: "/api/v1/test",
        statusCode: 200,
        durationMs: expect.any(Number),
      }),
      "HTTP request completed"
    );
    expect(JSON.stringify(vi.mocked(logger.info).mock.calls)).not.toContain(
      "private-value"
    );
  });

  it("logs client errors as warnings and preserves a valid incoming request ID", async () => {
    const handler = vi.fn(async () => new Response(null, { status: 401 }));
    const request = new NextRequest("http://localhost/api/v1/test", {
      headers: { "x-request-id": "trace-123" },
    });

    const response = await withRequestLogging(handler)(request);

    expect(response.status).toBe(401);
    expect(response.headers.get("x-request-id")).toBe("trace-123");
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ requestId: "trace-123", statusCode: 401 }),
      "HTTP request completed"
    );
  });

  it("logs thrown errors and rethrows them", async () => {
    const error = new Error("database failure");
    const handler = vi.fn(async () => {
      throw error;
    });
    const request = new NextRequest("http://localhost/api/v1/test");

    await expect(withRequestLogging(handler)(request)).rejects.toBe(error);

    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "GET",
        path: "/api/v1/test",
        statusCode: 500,
        errorType: "Error",
      }),
      "HTTP request failed"
    );
    expect(JSON.stringify(vi.mocked(logger.error).mock.calls)).not.toContain(
      "database failure"
    );
  });
});
