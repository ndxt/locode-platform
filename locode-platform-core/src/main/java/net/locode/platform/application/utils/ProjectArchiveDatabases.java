package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dto.ProjectArchivePackage;

import java.util.Map;
import java.util.TreeMap;

/** Database inventory is derived only from the frozen native service definitions. */
public final class ProjectArchiveDatabases {
    private ProjectArchiveDatabases() { }

    public static JSONArray read(ProjectArchivePackage archive) {
        Map<String, JSONObject> databases = new TreeMap<>();
        for (ProjectArchiveIO.DecodedDefinition definition : ProjectArchiveIO.decodeDefinitions(archive)) {
            if (!"service".equals(definition.objectKey().getString("kind"))) continue;
            JSONObject body = definition.body();
            if (!"D".equals(body.getString("serviceType"))) continue;
            JSONObject value = JSONObject.of("serviceId", body.getString("serviceId"),
                    "serviceName", body.getString("serviceName"), "serviceType", "D");
            if (body.get("dbtype") instanceof String type) value.put("dbtype", type);
            databases.put(value.getString("serviceId"), value);
        }
        return new JSONArray(databases.values());
    }
}
