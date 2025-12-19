package net.locode.platform.application.service;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.po.HistoryVersion;

import java.util.List;

public interface HistoryManager {

    void saveHistoryVersion(HistoryVersion historyVersion);

    void updateHistoryVersion(HistoryVersion historyVersion);

    void deleteHistoryVersion(String versionId);

    HistoryVersion getHistoryVersion(String versionId);

    List<HistoryVersion> listHistoryVersions(String relationId, PageDesc pageDesc);
}
