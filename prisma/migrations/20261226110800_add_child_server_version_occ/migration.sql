-- ==========================================
-- OCC for child profiles (server_version)
-- Existing rows get server_version = 1; updated_at is NOT modified.
-- ==========================================

-- ==========================================
-- children.server_version
-- ==========================================

ALTER TABLE "children"
ADD COLUMN "server_version" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "children"
ADD CONSTRAINT "children_server_version_check"
CHECK ("server_version" >= 1);


-- ==========================================
-- profile_change_operations.base_version / result_version
-- Nullable: rows created before OCC keep NULL.
-- ==========================================

ALTER TABLE "profile_change_operations"
ADD COLUMN "base_version" INTEGER,
ADD COLUMN "result_version" INTEGER;

ALTER TABLE "profile_change_operations"
ADD CONSTRAINT "profile_change_operations_base_version_check"
CHECK ("base_version" IS NULL OR "base_version" >= 0);

ALTER TABLE "profile_change_operations"
ADD CONSTRAINT "profile_change_operations_result_version_check"
CHECK ("result_version" IS NULL OR "result_version" >= 1);
