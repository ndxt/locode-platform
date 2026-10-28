-- Run in the platform control database after deploying the retired-module cleanup.
-- Confirm/export any historical records before dropping this obsolete table.
DROP TABLE IF EXISTS f_compile_problems;
