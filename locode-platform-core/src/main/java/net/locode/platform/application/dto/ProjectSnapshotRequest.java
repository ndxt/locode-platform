package net.locode.platform.application.dto;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;

import java.util.List;

/** 只读采集用途：DRAFT 保存研发设计，CURRENT 交换开发内容，RELEASE 采集正式来源。 */
public record ProjectSnapshotRequest(SnapshotType snapshotType, SelectionMode mode,
                                     List<String> requestedNodeIds, List<JSONObject> requestedObjectKeys) {
    public enum SnapshotType {
        DRAFT, CURRENT, RELEASE;

        public String archiveType() {
            return this == CURRENT ? DRAFT.name() : name();
        }
    }
    public enum SelectionMode { ALL, SELECTED }

    public ProjectSnapshotRequest {
        if (snapshotType == null || mode == null) throw invalid();
        requestedNodeIds = requestedNodeIds == null ? List.of() : List.copyOf(requestedNodeIds);
        requestedObjectKeys = requestedObjectKeys == null ? List.of()
                : requestedObjectKeys.stream().map(value -> JSON.parseObject(value.toJSONString())).toList();
        if (mode == SelectionMode.ALL && (!requestedNodeIds.isEmpty() || !requestedObjectKeys.isEmpty())) throw invalid();
        if (mode == SelectionMode.SELECTED && requestedNodeIds.isEmpty() && requestedObjectKeys.isEmpty()) throw invalid();
    }

    @Override
    public List<JSONObject> requestedObjectKeys() {
        return requestedObjectKeys.stream().map(value -> JSON.parseObject(value.toJSONString())).toList();
    }

    private static ObjectException invalid() {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_snapshot.invalid_selection"));
    }
}
