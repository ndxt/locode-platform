package net.locode.platform.resource.service;

import com.alibaba.fastjson2.JSONArray;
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

    void updateTableStruct(TableStruct tableStruct);

    TableStruct updateFromSql(TableStruct tableStruct);

    void deleteTableStruct(String tableId);

    String makeCreateSql(String tableId, DBType dbType);

    TableStruct getTableStruct(String tableId);

    TableStruct retrieveTableStruct(String tableId);

    List<TableStruct> listDatabaseTables(String databaseId, Map<String, Object> filterMap, PageDesc pageDesc);

    JSONArray statTables(String keyWord);

    JSONArray searchTables(String keyWord, String industryCategory, PageDesc pageDesc);

    ResponseData publishTable(TableStruct struct, UserInfo recorder);

    ResponseData publishModuleTables(String moduleId, UserInfo recorder);

}
