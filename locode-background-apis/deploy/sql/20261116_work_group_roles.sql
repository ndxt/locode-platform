-- Apply once to the platform database while its API instances are stopped.
-- Back up f_work_group before running; restart every API instance afterwards to
-- discard cached group roles. The UPDATE is atomic and safe to run again.
-- Project members receive the former developer permissions. Independent file
-- library members keep member access; library administration remains manager-only.
-- Tenant roles and all membership/authorization fields remain unchanged.
UPDATE f_work_group SET role_code = 'member' WHERE role_code IN ('developer', 'projectMember');
