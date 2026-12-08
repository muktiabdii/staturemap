import { NextRequest } from "next/server";
import { role, ADMIN_ROLES } from "@/src/lib/api-middleware";
import { paginatedResponse, errorResponse, parseSortParam } from "@/src/lib/api-utils";
import { listChildQuerySchema } from "@/src/server/validators";
import { ChildService } from "@/src/server/services";

// GET /api/v1/admin/children
// Lists children for Admin with optional filters and pagination.
// Supports: ?page=1&limit=10&sort=name&search=...&region_code=...&record_status=...
export const GET = role(ADMIN_ROLES, async (req: NextRequest) => {
  const url = req.nextUrl;
  const rawQuery = {
    region_code: url.searchParams.get("region_code") ?? undefined,
    record_status: url.searchParams.get("record_status") ?? undefined,
    search: url.searchParams.get("search") ?? undefined,
    page: url.searchParams.get("page") ?? undefined,
    limit: url.searchParams.get("limit") ?? undefined,
    sort: url.searchParams.get("sort") ?? undefined,
  };

  const parsed = listChildQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    const errors = parsed.error.issues.map((issue) => ({
      rule: issue.code,
      field: issue.path.join("."),
      message: issue.message,
    }));
    return errorResponse("Validasi gagal", 422, errors);
  }

  const { region_code, record_status, search, page, limit, sort } = parsed.data;

  try {
    const { data, total } = await ChildService.listAdmin({
      regionCode: region_code,
      recordStatus: record_status,
      search,
      page,
      limit,
      sort: parseSortParam(sort, { updatedAt: "desc" }),
    });
    return paginatedResponse(data, total, page, limit);
  } catch (err) {
    console.error("[GET /api/v1/admin/children]", err);
    return errorResponse("Terjadi kesalahan pada server", 500);
  }
});
