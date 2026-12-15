import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { logger } from "@/src/lib/logger";

type RouteContext = { params?: Promise<Record<string, string>> };

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;

export function withRequestLogging(
  handler: (req: NextRequest, ctx?: RouteContext) => Promise<Response>
) {
  return async (req: NextRequest, ctx?: RouteContext): Promise<Response> => {
    const startedAt = Date.now();
    const suppliedRequestId = req.headers.get("x-request-id");
    const requestId =
      suppliedRequestId && REQUEST_ID_PATTERN.test(suppliedRequestId)
        ? suppliedRequestId
        : randomUUID();
    const logFields = {
      requestId,
      method: req.method,
      path: req.nextUrl.pathname,
    };

    try {
      const response = await handler(req, ctx);
      const durationMs = Date.now() - startedAt;
      response.headers.set("x-request-id", requestId);

      const completedFields = {
        ...logFields,
        statusCode: response.status,
        durationMs,
      };

      if (response.status >= 500) {
        logger.error(completedFields, "HTTP request completed");
      } else if (response.status >= 400) {
        logger.warn(completedFields, "HTTP request completed");
      } else {
        logger.info(completedFields, "HTTP request completed");
      }

      return response;
    } catch (error) {
      logger.error(
        {
          ...logFields,
          statusCode: 500,
          durationMs: Date.now() - startedAt,
          errorType: error instanceof Error ? error.name : "UnknownError",
        },
        "HTTP request failed"
      );
      throw error;
    }
  };
}
