package net.locode.platform.application.dto;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

/** manifest2与受控文件的唯一内存模型；调用方不能修改已冻结的快照。 */
public final class ProjectArchivePackage {
    private final String manifestJson;
    private final Map<String, byte[]> files;

    public ProjectArchivePackage(JSONObject manifest, Map<String, byte[]> files) {
        if (manifest == null || files == null) throw new IllegalArgumentException("Archive manifest and files are required");
        this.manifestJson = JSON.toJSONString(manifest, JSONWriter.Feature.WriteMapNullValue);
        this.files = copyFiles(files);
    }

    public JSONObject manifest() { return JSON.parseObject(manifestJson); }

    public Map<String, byte[]> files() { return copyFiles(files); }

    public Set<String> filePaths() { return files.keySet(); }

    public byte[] file(String path) {
        byte[] bytes = files.get(path);
        return bytes == null ? null : bytes.clone();
    }

    public long fileBytes() { return files.values().stream().mapToLong(file -> file.length).sum(); }

    private static Map<String, byte[]> copyFiles(Map<String, byte[]> values) {
        Map<String, byte[]> result = new LinkedHashMap<>();
        for (Map.Entry<String, byte[]> entry : values.entrySet()) {
            if (entry.getKey() == null || entry.getValue() == null) throw new IllegalArgumentException("Archive file entries cannot be null");
            result.put(entry.getKey(), entry.getValue().clone());
        }
        return Collections.unmodifiableMap(result);
    }
}
