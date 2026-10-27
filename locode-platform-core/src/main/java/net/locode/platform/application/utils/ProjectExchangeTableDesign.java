package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import org.apache.commons.lang3.StringUtils;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Source exchange documents carry metadata structure and presentation layout, never draft structure. */
public final class ProjectExchangeTableDesign {
    private ProjectExchangeTableDesign() { }

    public static JSONObject project(JSONObject original, Map<String, JSONObject> metadata,
                                     List<JSONObject> relations, List<JSONObject> services) {
        JSONObject source = original == null ? new JSONObject() : original;
        JSONObject sourceGraph = source.get("graph") instanceof JSONObject graph ? graph : source;
        Map<String, JSONObject> layouts = new LinkedHashMap<>();
        for (Object value : rows(sourceGraph.get("tables"))) if (value instanceof JSONObject row)
            layouts.put(row.getString("id"), row);
        JSONArray tables = new JSONArray(), positions = new JSONArray();
        Map<String, String> nodes = new LinkedHashMap<>();
        for (Object value : rows(source.get("tables"))) {
            if (!(value instanceof JSONObject member)) continue;
            JSONObject sources = member.get("sources") instanceof JSONObject object ? object : new JSONObject();
            JSONObject reference = sources.get("metadata") instanceof JSONObject storedMetadata ? storedMetadata
                    : member.get("info") instanceof JSONObject legacyMetadata ? legacyMetadata : null;
            String tableId = reference == null ? null : reference.getString(reference.containsKey("id") ? "id" : "tableId");
            JSONObject table = tableId == null ? null : metadata.get(tableId);
            if (table == null) continue;
            String nodeId = member.getString("id");
            JSONObject extension = member.get("extends") instanceof JSONObject object ? object : null;
            if (StringUtils.isBlank(nodeId) && extension != null) nodeId = extension.getString("id");
            if (StringUtils.isBlank(nodeId)) nodeId = tableId;
            if (nodes.putIfAbsent(tableId, nodeId) != null) continue;
            JSONObject snapshot = copy(table); snapshot.put("id", tableId);
            JSONArray columns = new JSONArray();
            for (Object column : rows(table.get("columns"))) if (column instanceof JSONObject body) columns.add(column(body));
            snapshot.put("columns", columns);
            tables.add(JSONObject.of("id", nodeId, "resourceId", table.getString("serviceId"),
                    "tableName", table.getString("tableName"), "sources", JSONObject.of("metadata", snapshot)));
            JSONObject layout = layouts.get(nodeId);
            if (layout == null) layout = extension == null ? member : extension;
            JSONObject position = fields(layout, List.of("position", "groupIds"));
            position.put("id", nodeId); position.put("resourceId", table.getString("serviceId"));
            position.put("tableName", table.getString("tableName")); positions.add(position);
        }
        JSONArray edges = new JSONArray();
        for (JSONObject relation : relations) {
            String parent = nodes.get(relation.getString("parentTableId")), child = nodes.get(relation.getString("childTableId"));
            if (parent == null || child == null) continue;
            JSONObject data = fields(relation, List.of("relationName", "relationComment", "relationDetail"));
            data.put("metadataRelationId", relation.getString("relationId"));
            edges.add(JSONObject.of("id", relation.getString("relationId"), "type", "relation", "source", parent, "target", child, "data", data));
        }
        JSONArray resources = new JSONArray();
        for (JSONObject service : services) if ("D".equals(service.getString("serviceType")))
            resources.add(JSONObject.of("resourceId", service.getString("serviceId"), "resourceName", service.getString("serviceName")));
        JSONObject graph = fields(sourceGraph, List.of("id", "name", "databaseType", "viewport"));
        JSONArray groups = new JSONArray();
        for (Object value : rows(sourceGraph.get("groups"))) if (value instanceof JSONObject group)
            groups.add(fields(group, List.of("id", "name", "color", "position", "width", "height", "collapsed", "parentId")));
        graph.put("groups", groups); graph.put("tables", positions); graph.put("relations", edges);
        graph.put("tableIds", new JSONArray(nodes.values()));
        return JSONObject.of("type", "database-er-module-table-design", "format", "unified", "version", 2,
                "resources", resources, "tables", tables, "graph", graph);
    }

    private static JSONObject column(JSONObject body) {
        JSONObject value = JSONObject.of("name", body.getString("columnName"), "type",
                StringUtils.defaultIfBlank(body.getString("columnType"), body.getString("fieldType")), "raw", copy(body));
        Map<String, String> names = Map.of("fieldLabelName", "label", "columnComment", "comment", "mandatory", "notNull",
                "primaryKey", "isPrimaryKey", "columnLength", "length", "scale", "scale", "fieldType", "fieldType",
                "propertyName", "propertyName", "defaultValue", "defaultValue");
        names.forEach((from, to) -> { if (body.containsKey(from)) value.put(to, body.get(from)); });
        return value;
    }

    private static JSONArray rows(Object value) { return value instanceof JSONArray array ? array : new JSONArray(); }
    private static JSONObject fields(JSONObject source, List<String> names) {
        JSONObject result = new JSONObject();
        for (String name : names) if (source.containsKey(name)) result.put(name, source.get(name));
        return copy(result);
    }
    private static JSONObject copy(JSONObject value) {
        return JSON.parseObject(JSON.toJSONString(value, JSONWriter.Feature.WriteMapNullValue));
    }
}
