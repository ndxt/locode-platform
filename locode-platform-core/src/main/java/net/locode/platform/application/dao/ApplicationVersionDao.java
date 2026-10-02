package net.locode.platform.application.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ApplicationVersion;
import net.locode.platform.framework.common.I18nSupport;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository("applicationVersionDao")
public class ApplicationVersionDao extends BaseDaoImpl<ApplicationVersion, String> {
    public void assertSchemaAvailable() {
        try {
            listObjectsBySql("select APP_VERSION_ID,APPLICATION_ID,TOP_UNIT,PROJECT_IDENTITY,VERSION_LABEL,FORMAT_VERSION,CONTENT_DIGEST,REPOSITORY_KEY,GIT_COMMIT_ID,TAG_NAME,TAG_OBJECT_ID,RELEASE_STATE,OPERATION_ID,NOTE_INFO,CREATE_TIME,CREATOR,RELEASE_TIME from F_APPLICATION_VERSION where 1=0", new Object[0]);
        } catch (RuntimeException failure) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_release.migration_required"));
        }
    }
    public ApplicationVersion findForUpdate(String id) { return first(listObjectsBySql("select * from F_APPLICATION_VERSION where APP_VERSION_ID=? for update", new Object[]{id})); }
    public ApplicationVersion findByOperation(String operationId, boolean forUpdate) {
        return first(listObjectsBySql("select * from F_APPLICATION_VERSION where OPERATION_ID=?" + (forUpdate ? " for update" : ""), new Object[]{operationId}));
    }
    public ApplicationVersion findByLabel(String topUnit, String appId, String label) {
        return first(listObjectsBySql("select * from F_APPLICATION_VERSION where TOP_UNIT=? and APPLICATION_ID=? and VERSION_LABEL=?", new Object[]{topUnit, appId, label}));
    }
    public List<ApplicationVersion> listReleases(String topUnit, String appId, String identity, int limit) {
        return listObjectsBySql("select * from F_APPLICATION_VERSION where TOP_UNIT=? and APPLICATION_ID=? and PROJECT_IDENTITY=? and FORMAT_VERSION=2 and RELEASE_STATE is not null order by CREATE_TIME desc,APP_VERSION_ID desc limit ?",
                new Object[]{topUnit, appId, identity, limit});
    }
    public int insertReservation(ApplicationVersion value) {
        return DatabaseOptUtils.doExecuteSql(this, "insert into F_APPLICATION_VERSION "
            + "(APP_VERSION_ID,APPLICATION_ID,TOP_UNIT,PROJECT_IDENTITY,VERSION_LABEL,FORMAT_VERSION,CONTENT_DIGEST,REPOSITORY_KEY,GIT_COMMIT_ID,TAG_NAME,TAG_OBJECT_ID,RELEASE_STATE,OPERATION_ID,NOTE_INFO,CREATE_TIME,CREATOR,RELEASE_TIME) values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            new Object[]{value.getAppVersionId(), value.getApplicationId(), value.getTopUnit(), value.getProjectIdentity(), value.getVersionLabel(), value.getFormatVersion(), value.getContentDigest(), value.getRepositoryKey(), value.getGitCommitId(), value.getTagName(), value.getTagObjectId(), value.getReleaseState(), value.getOperationId(), value.getNoteInfo(), value.getCreateTime(), value.getCreator(), value.getReleaseTime()});
    }
    public int compareAndSet(ApplicationVersion value, String expectedState) {
        return DatabaseOptUtils.doExecuteSql(this, "update F_APPLICATION_VERSION set CONTENT_DIGEST=?,GIT_COMMIT_ID=?,TAG_OBJECT_ID=?,RELEASE_STATE=?,RELEASE_TIME=? where APP_VERSION_ID=? and TOP_UNIT=? and APPLICATION_ID=? and PROJECT_IDENTITY=? and OPERATION_ID=? and REPOSITORY_KEY=? and RELEASE_STATE=?",
            new Object[]{value.getContentDigest(), value.getGitCommitId(), value.getTagObjectId(), value.getReleaseState(), value.getReleaseTime(), value.getAppVersionId(), value.getTopUnit(), value.getApplicationId(), value.getProjectIdentity(), value.getOperationId(), value.getRepositoryKey(), expectedState});
    }
    private static ApplicationVersion first(List<ApplicationVersion> rows) { return rows == null || rows.isEmpty() ? null : rows.get(0); }
}
