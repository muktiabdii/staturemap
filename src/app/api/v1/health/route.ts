import { NextResponse } from "next/server";

// GET /api/v1/health
// Liveness probe for Docker/Nginx healthchecks. Deliberately bare:
// no auth, no DB/Redis query, no internal details. The body contract
// { "status": "ok" } is fixed — deployment tooling depends on it.
// Excluded from the standard apiResponse wrapper by design.
export async function GET() {
  return NextResponse.json({ status: "ok" }, { status: 200 });
}
