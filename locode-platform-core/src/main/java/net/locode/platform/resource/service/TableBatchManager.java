package net.locode.platform.resource.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.po.TableStruct;

import java.util.List;

public interface TableBatchManager {

    JSONArray changeDraftColumns(JSONObject form, String user, boolean delete);

    JSONObject captureTable(String resourceId, String tableName);

    void confirmMissing(String resourceId, List<MetaTable> missing);

    void record(String resourceId, String[] selectedNames);

    void refreshDraftStatus(String metadataId);

    String status(TableStruct draft);

    List<String> makeAlterTableSqlList(DataService databaseInfo, TableStruct struct, MetaTable pendingMetaTable);

    /** Reuse presence from the caller's current physical read; null requests a fresh identity check. */
    List<String> makeAlterTableSqlList(DataService databaseInfo, TableStruct struct, MetaTable pendingMetaTable,
                                     Boolean physicalExists);

    /** Reuse the caller's current KEY_SEQ evidence instead of another physical inspection. */
    List<String> makeAlterTableSqlList(DataService databaseInfo, TableStruct struct, MetaTable pendingMetaTable,
                                     Boolean physicalExists, JSONObject physicalSupplement);

    JSONArray previewRevert(JSONArray targets, String user);

    JSONArray revert(JSONArray targets, String user);
}
