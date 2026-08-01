package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.model.DatasetDescriptor;

import java.util.LinkedHashMap;
import java.util.Map;

/** 读取 schemaProps 中 DDE 设计期数据集声明的兼容适配器。 */
public final class DatasetSchemaPropsSupport {

    public static final String DDE_KEY = "dde";
    public static final String DATASETS_KEY = "datasets";

    private DatasetSchemaPropsSupport() {
    }

    public static Map<String, DatasetDescriptor> readDeclaredDescriptors(JSONObject schemaProps) {
        Map<String, DatasetDescriptor> result = new LinkedHashMap<>();
        if (schemaProps == null) {
            return result;
        }
        JSONObject dde = schemaProps.getJSONObject(DDE_KEY);
        JSONObject datasets = dde == null ? null : dde.getJSONObject(DATASETS_KEY);
        if (datasets == null) {
            return result;
        }
        for (Map.Entry<String, Object> entry : datasets.entrySet()) {
            if (!(entry.getValue() instanceof JSONObject declaration)) {
                continue;
            }
            DatasetDescriptor descriptor = new DatasetDescriptor();
            descriptor.setDatasetId(entry.getKey());
            descriptor.setDeclaredShape(declaration.getString("shape"));
            descriptor.setSchemaHint(declaration.getJSONObject("schema"));
            descriptor.setSourceRef(declaration.getJSONObject("sourceHint"));
            descriptor.setSchemaVersion(declaration.getString("schemaVersion"));
            descriptor.setMaterialization(declaration.getString("materializationHint"));
            descriptor.setRepeatable(declaration.getBoolean("repeatable"));
            descriptor.setPageable(declaration.getBoolean("pageable"));
            descriptor.setSensitive(Boolean.TRUE.equals(declaration.getBoolean("sensitive")));
            for (Object path : declaration.getJSONArray("sensitivePaths") == null
                ? java.util.Collections.emptyList()
                : declaration.getJSONArray("sensitivePaths")) {
                descriptor.addSensitivePath(String.valueOf(path));
            }
            result.put(entry.getKey(), descriptor);
        }
        return result;
    }
}
