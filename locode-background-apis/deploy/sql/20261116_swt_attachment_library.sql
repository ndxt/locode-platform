-- Company development data correction requested for application P5r46zx8.
-- Back up the source library, its folders/files/group rows and the application's
-- four affected page drafts/publications before execution. Run while writes to
-- this application are stopped. This script does not grant project membership.
-- The native page update must replace the old libraryId with P5r46zx8 in the
-- upload-component references in the four affected pages before reopening it.
-- Preserve the unrelated unbound U library d70c0323aaea7a5448c3f27edbfe327f.
START TRANSACTION;

-- Existing application attachments directory: tlwtDiApSHSmo81MdlknNA.
SELECT APPLICATION_ID FROM f_application_info WHERE APPLICATION_ID = 'P5r46zx8' FOR UPDATE;
SELECT library_id FROM f_file_library_info
WHERE library_id IN ('P5r46zx8', 'd952359fd49f4489a137b3090ff7a8f9') FOR UPDATE;

UPDATE f_file_info SET library_id = 'P5r46zx8'
WHERE library_id = 'd952359fd49f4489a137b3090ff7a8f9'
  AND application_id = 'P5r46zx8' AND top_unit = 'Txuy9xgj';

UPDATE f_file_folder_info SET library_id = 'P5r46zx8'
WHERE library_id = 'd952359fd49f4489a137b3090ff7a8f9'
  AND folder_id <> 'd952359fd49f4489a137b3090ff7a8f9';

UPDATE f_file_folder_info SET parent_folder = 'tlwtDiApSHSmo81MdlknNA'
WHERE folder_id = '409ec3744b0b4bfb980c19'
  AND parent_folder = 'd952359fd49f4489a137b3090ff7a8f9'
  AND library_id = 'P5r46zx8';

DELETE FROM f_file_folder_info
WHERE folder_id = 'd952359fd49f4489a137b3090ff7a8f9'
  AND library_id = 'd952359fd49f4489a137b3090ff7a8f9'
  AND NOT EXISTS (SELECT 1 FROM f_file_info f
                  WHERE f.folder_id = 'd952359fd49f4489a137b3090ff7a8f9')
  AND NOT EXISTS (SELECT 1 FROM (SELECT parent_folder FROM f_file_folder_info) children
                  WHERE children.parent_folder = 'd952359fd49f4489a137b3090ff7a8f9');

DELETE FROM f_file_library_info
WHERE library_id = 'd952359fd49f4489a137b3090ff7a8f9'
  AND NOT EXISTS (SELECT 1 FROM f_file_info f
                  WHERE f.library_id = 'd952359fd49f4489a137b3090ff7a8f9')
  AND NOT EXISTS (SELECT 1 FROM f_file_folder_info d
                  WHERE d.library_id = 'd952359fd49f4489a137b3090ff7a8f9');

DELETE FROM f_work_group
WHERE group_id = 'd952359fd49f4489a137b3090ff7a8f9'
  AND NOT EXISTS (SELECT 1 FROM f_file_library_info l
                  WHERE l.library_id = 'd952359fd49f4489a137b3090ff7a8f9');

COMMIT;
