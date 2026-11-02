-- One-time removal of configurable branch/tag names. The new API rejects these fields.
-- Pre-release contract replacement: remove obsolete settings, including custom names.
-- Repository test data is reset separately; this script does not change remote refs.
DROP PROCEDURE IF EXISTS locode_git_conventions;
DELIMITER $$
CREATE PROCEDURE locode_git_conventions()
BEGIN
    IF EXISTS (SELECT 1 FROM f_application_info WHERE git_config IS NOT NULL AND NOT JSON_VALID(git_config)) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Invalid git_config JSON; inspect before removing obsolete configuration';
    END IF;
    IF EXISTS (SELECT 1 FROM f_application_info WHERE JSON_CONTAINS_PATH(git_config,'one',
        '$.developmentBranch','$.releaseBranch','$.tagPrefix') AND (GIT_CONFIG_REVISION IS NULL OR GIT_CONFIG_REVISION=9223372036854775807)) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Invalid Git config revision; inspect before migration';
    END IF;
    UPDATE f_application_info SET git_config=JSON_REMOVE(git_config,'$.developmentBranch','$.releaseBranch','$.tagPrefix'),
        GIT_CONFIG_REVISION=GIT_CONFIG_REVISION+1
      WHERE JSON_CONTAINS_PATH(git_config,'one','$.developmentBranch','$.releaseBranch','$.tagPrefix');
END$$
DELIMITER ;
CALL locode_git_conventions();
DROP PROCEDURE locode_git_conventions;
