package net.locode.platform.dde.model;

import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.annotation.JSONField;
import lombok.Data;

import java.io.Serializable;
import java.util.LinkedHashSet;
import java.util.Set;

/**
 * 描述 DDE 数据集的旁路元信息。
 *
 * <p>该对象不改变 {@link BizModel#getDataSet(String)} 返回的数据形态。
 * 声明期字段可以来自 API 的 schemaProps，运行期字段只属于当前一次执行。</p>
 */
@Data
public class DatasetDescriptor implements Serializable {

    private static final long serialVersionUID = 1L;

    public static final String SHAPE_UNKNOWN = "unknown";
    public static final String SHAPE_SCALAR = "scalar";
    public static final String SHAPE_ROW = "row";
    public static final String SHAPE_LIST = "list";
    public static final String SHAPE_PAGE = "page";
    public static final String SHAPE_FILE = "file";

    public static final String MATERIALIZATION_UNKNOWN = "unknown";
    public static final String MATERIALIZATION_MEMORY = "memory";
    public static final String MATERIALIZATION_FILE = "file";
    public static final String MATERIALIZATION_STREAM_RESERVED = "stream-reserved";

    private String datasetId;
    private String producerNodeId;

    /** 设计期声明的形态。 */
    private String declaredShape;
    /** 当前运行实际观察到的形态。 */
    private String actualShape;
    private String materialization;
    private JSONObject schemaHint;
    private JSONObject sourceRef;

    private Long rowCount;
    private Long estimatedTotal;
    private Long byteSizeEstimate;
    private Boolean truncated;
    private Boolean repeatable;
    private Boolean pageable;
    private Boolean sensitive;

    private Set<String> sensitivePaths;
    private String schemaVersion;
    private long revision;

    @JSONField(serialize = false, deserialize = false)
    public boolean hasSensitivePaths() {
        return sensitivePaths != null && !sensitivePaths.isEmpty();
    }

    public void addSensitivePath(String path) {
        if (path == null || path.isBlank()) {
            return;
        }
        if (sensitivePaths == null) {
            sensitivePaths = new LinkedHashSet<>();
        }
        sensitivePaths.add(path);
    }

    public DatasetDescriptor copy() {
        DatasetDescriptor copy = new DatasetDescriptor();
        copy.datasetId = datasetId;
        copy.producerNodeId = producerNodeId;
        copy.declaredShape = declaredShape;
        copy.actualShape = actualShape;
        copy.materialization = materialization;
        copy.schemaHint = schemaHint == null ? null : JSONObject.from(schemaHint);
        copy.sourceRef = sourceRef == null ? null : JSONObject.from(sourceRef);
        copy.rowCount = rowCount;
        copy.estimatedTotal = estimatedTotal;
        copy.byteSizeEstimate = byteSizeEstimate;
        copy.truncated = truncated;
        copy.repeatable = repeatable;
        copy.pageable = pageable;
        copy.sensitive = sensitive;
        copy.sensitivePaths = sensitivePaths == null
            ? null : new LinkedHashSet<>(sensitivePaths);
        copy.schemaVersion = schemaVersion;
        copy.revision = revision;
        return copy;
    }

    public static DatasetDescriptor forDataset(String datasetId, Object value) {
        DatasetDescriptor descriptor = new DatasetDescriptor();
        descriptor.datasetId = datasetId;
        descriptor.actualShape = inferShape(value);
        descriptor.materialization = value instanceof FileDataSet
            ? MATERIALIZATION_FILE : MATERIALIZATION_MEMORY;
        descriptor.rowCount = inferRowCount(value);
        descriptor.truncated = false;
        descriptor.sensitive = false;
        return descriptor;
    }

    public static String inferShape(Object value) {
        if (value == null) {
            return SHAPE_UNKNOWN;
        }
        if (value instanceof FileDataSet) {
            return SHAPE_FILE;
        }
        if (value instanceof java.util.Collection<?> || value.getClass().isArray()) {
            return SHAPE_LIST;
        }
        if (value instanceof java.util.Map<?, ?>) {
            return SHAPE_ROW;
        }
        return SHAPE_SCALAR;
    }

    public static long inferRowCount(Object value) {
        if (value == null) {
            return 0;
        }
        if (value instanceof java.util.Collection<?> collection) {
            return collection.size();
        }
        if (value != null && value.getClass().isArray()) {
            return java.lang.reflect.Array.getLength(value);
        }
        if (value instanceof FileDataSet) {
            return 1;
        }
        return 1;
    }
}
