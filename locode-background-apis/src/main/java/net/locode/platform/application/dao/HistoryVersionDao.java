package net.locode.platform.application.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.po.HistoryVersion;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Map;

@Repository
public class HistoryVersionDao extends BaseDaoImpl<HistoryVersion, String> {

    public void saveHistoryVersion(HistoryVersion historyVersion) {
        super.saveNewObject(historyVersion);
    }

    public void updateHistoryVersion(HistoryVersion historyVersion) {
        super.updateObject(new String[]{"versionTag", "versionMemo"}, historyVersion);
    }

    public void deleteHistoryVersion(String versionId) {
        super.deleteObjectById(versionId);
    }

    public HistoryVersion getHistoryVersion(String versionId) {
        return super.getObjectById(versionId);
    }

    public List<HistoryVersion> listHistoryVersions(String relationId, PageDesc pageDesc) {
        return super.listObjectsByProperties(Map.of( "relationId", relationId),
                        pageDesc);
    }

}
