package net.locode.platform.resource.service;

import com.centit.support.database.utils.DBType;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.TableStruct;
import net.locode.platform.system.po.UserInfo;

import java.util.List;
import java.util.Map;

public interface TableStructManager {

    void saveTableStruct(TableStruct tableStruct);

    TableStruct updateViewSql(TableStruct tableStruct);

    void updateTableStruct(TableStruct tableStruct, String expectedFingerprint);

    TableStruct updateFromSql(TableStruct tableStruct);

    void deleteTableStruct(String tableId);

    String makeCreateSql(String tableId, DBType dbType);

    List<String> makePublishSqlList(String tableId);

    com.alibaba.fastjson2.JSONObject previewPublish(String tableId);

    com.alibaba.fastjson2.JSONArray listPublishAttempts(String tableId);

    com.alibaba.fastjson2.JSONObject reconcilePublishAttempt(String tableId, String attemptId, String receiptFingerprint,
            Map<String, String> expectedGenerations, UserInfo recorder);

    ResponseData publishReviewed(String tableId, String fingerprint, Map<String, String> expectedGenerations, UserInfo recorder);

    TableStruct getTableStruct(String tableId);

    List<TableStruct> listDatabaseTables(String databaseId, Map<String, Object> filterMap, PageDesc pageDesc);

    ResponseData publishTable(TableStruct struct, UserInfo recorder);

    ResponseData publishDatabaseTables(String databaseId, com.alibaba.fastjson2.JSONArray targets, Map<String, String> expectedGenerations, UserInfo recorder);

}
