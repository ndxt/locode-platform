package net.locode.platform.migration.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.migration.dto.MigrationObjectType;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import org.springframework.stereotype.Component;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** No caller supplied identifiers or SQL. Password columns are never selected. */
@Component
public class LegacyMigrationReader {
    public enum Table {
        UNIT("F_UNITINFO", "unitcode,parentunit,unittype,isvalid,unitname,unitshortname,unitdesc,depno,unitorder,area"),
        USER("F_USERINFO", "usercode,isvalid,loginname,username,userdesc,regemail,usertype,userkind,userorder,officephone,contactphone,unitname,orgcode,areacode"),
        ROLE("F_ROLEINFO", "rolecode,rolename,isvalid,roledesc"),
        CATALOG("F_DATACATALOG", "catalogcode,catalogname,catalogstyle,catalogtype,catalogdesc,fielddesc,dictionarytype,isupload"),
        DICTIONARY("F_DATADICTIONARY", "catalogcode,datacode,extracode,extracode2,datatag,datavalue,datastyle,datadesc"),
        USER_UNIT("F_USERUNIT", "unitcode,usercode,userstation,userrank,rankmemo,isprimary"),
        USER_ROLE("F_USERROLE", "usercode,rolecode,obtaindate,secededate,changedesc");

        private final String table;
        private final String columns;
        Table(String table, String columns) { this.table = table; this.columns = columns; }
        public String sql() { return "select " + columns + " from " + table; }
    }

    private final MetaDataCache metadata;
    private final ApplicationResourcesManager resources;

    public LegacyMigrationReader(MetaDataCache metadata, ApplicationResourcesManager resources) {
        this.metadata = metadata; this.resources = resources;
    }

    private record Query(String predicate, List<Object> values) { }

    /** Fixed predicates only. Re-read the current row and the source dependencies used to validate it. */
    public Map<Table, JSONObject> readFor(JSONObject record) {
        Map<Table, Query> queries = new LinkedHashMap<>();
        JSONObject extra = record.getJSONObject("extra");
        MigrationObjectType type = MigrationObjectType.valueOf(record.getString("objectType"));
        switch (type) {
            case UNIT -> queries.put(Table.UNIT, new Query("", List.of()));
            case USER -> {
                queries.put(Table.USER, new Query(" where usercode=? or loginname=?", java.util.Arrays.asList(extra.get("usercode"), extra.get("loginname"))));
                queries.put(Table.USER_UNIT, new Query(" where usercode=?", java.util.Arrays.asList(extra.get("usercode"))));
            }
            case ROLE -> queries.put(Table.ROLE, new Query(" where rolecode=?", java.util.Arrays.asList(extra.get("rolecode"))));
            case USER_UNIT -> queries.put(Table.USER_UNIT, new Query(" where usercode=?", java.util.Arrays.asList(extra.get("usercode"))));
            case USER_ROLE -> queries.put(Table.USER_ROLE, new Query(" where usercode=? and rolecode=?", java.util.Arrays.asList(extra.get("usercode"), extra.get("rolecode"))));
            case DICTIONARY, POSITION -> {
                queries.put(Table.CATALOG, new Query(" where catalogcode=?", java.util.Arrays.asList(extra.get("catalogcode"))));
                if (extra.containsKey("datacode")) {
                    queries.put(Table.DICTIONARY, new Query(" where catalogcode=?", java.util.Arrays.asList(extra.get("catalogcode"))));
                }
            }
        }
        return read(queries);
    }

    public Map<Table, JSONObject> read() {
        Map<Table, Query> queries = new LinkedHashMap<>();
        for (Table table : Table.values()) { queries.put(table, new Query("", List.of())); }
        return read(queries);
    }

    private Map<Table, JSONObject> read(Map<Table, Query> queries) {
        Map<Table, JSONObject> result = new LinkedHashMap<>();
        DataService service = metadata.getDataService(MigrationPolicy.SOURCE);
        if (service == null || !DataService.TYPE_DATABASE.equals(service.getServiceType())
                || !MigrationPolicy.TENANT.equals(service.getTopUnit())
                || resources.listApplicationResources(MigrationPolicy.APPLICATION, "1", null).stream()
                    .noneMatch(r -> MigrationPolicy.SOURCE.equals(r.getResourceId()) && MigrationPolicy.TENANT.equals(r.getTopUnit()))) {
            throw MigrationPolicy.error("source_scope");
        }
        // An independent connection prevents joining a Gateway's write transaction.
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(service)) {
            for (Table table : Table.values()) {
                JSONObject snapshot = new JSONObject();
                Query query = queries.get(table);
                if (query == null) { result.put(table, JSONObject.of("status", "READY", "rows", List.of())); continue; }
                try (PreparedStatement statement = connection.prepareStatement(table.sql() + query.predicate())) {
                    for (int i = 0; i < query.values().size(); i++) { statement.setObject(i + 1, query.values().get(i)); }
                    statement.setQueryTimeout(60);
                    statement.setFetchSize(500);
                    List<JSONObject> rows = new ArrayList<>();
                    try (ResultSet rs = statement.executeQuery()) {
                        ResultSetMetaData columns = rs.getMetaData();
                        while (rs.next()) {
                            JSONObject row = new JSONObject();
                            for (int i = 1; i <= columns.getColumnCount(); i++) {
                                Object value = rs.getObject(i);
                                if (value instanceof java.sql.Clob clob) {
                                    value = clob.getSubString(1, Math.toIntExact(clob.length()));
                                }
                                row.put(columns.getColumnLabel(i).toLowerCase(Locale.ROOT), value);
                            }
                            rows.add(row);
                        }
                    }
                    snapshot.put("rows", rows);
                    snapshot.put("status", "READY");
                } catch (Exception failure) {
                    snapshot.put("status", "READ_FAILED");
                    // Never disclose JDBC URLs, credentials, or driver exception text.
                    snapshot.put("errorCode", "SOURCE_READ_FAILED");
                }
                result.put(table, snapshot);
            }
            // The source adapter executes SELECT only and never commits source work.
            if (!connection.getAutoCommit()) { connection.rollback(); }
        } catch (Exception failure) {
            for (Table table : Table.values()) {
                JSONObject snapshot = new JSONObject();
                snapshot.put("status", "READ_FAILED");
                snapshot.put("errorCode", "SOURCE_CONNECTION_FAILED");
                result.put(table, snapshot);
            }
        }
        return result;
    }
}
