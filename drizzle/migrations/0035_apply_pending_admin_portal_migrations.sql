-- No schema change in this file.
-- Applying it makes the migration runner execute the three already-queued
-- admin portal hardening migrations, in journal order and exactly as written:
--   0032_admin_portal_hardening.sql
--   0033_admin_analytics_metrics.sql
--   0034_admin_worker_list.sql
SELECT 1;