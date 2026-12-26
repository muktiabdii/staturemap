import { NextRequest, NextResponse } from "next/server";
import { role, NAKES_ROLES } from "@/src/lib/api-middleware";
import { errorResponse } from "@/src/lib/api-utils";
import { pushSyncSchema } from "@/src/server/validators";
import { SyncService } from "@/src/server/services";
import type { AuthUser } from "@/src/lib/api-middleware";

// POST /api/v1/sync/push
// Accepts a batch of child profile changes and screenings from a Nakes device.
// Children are processed first, then screenings are validated independently
// against current database state (existence, region, and ACTIVE status).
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

  try {
    // 1. Process children first
    const childResults = await SyncService.processChildren(authUser, children);

    // 2. Process screenings independently of child push results
    const screeningResults = await SyncService.processScreenings(authUser, screenings);

    return NextResponse.json(
      {
        results: {
          children: childResults,
          screenings: screeningResults,
        },
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("[POST /api/v1/sync/push]", err instanceof Error ? err.name : "UnknownError");
    return errorResponse("Terjadi kesalahan pada server", 500);
  }
});
