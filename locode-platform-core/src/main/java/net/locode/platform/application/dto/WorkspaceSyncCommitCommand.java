package net.locode.platform.application.dto;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;
import net.locode.platform.framework.common.I18nSupport;

import java.io.Serializable;
import java.util.ArrayList;
import java.util.List;

@Data
@Schema(title = "工作区同步提交")
public class WorkspaceSyncCommitCommand implements Serializable {
    private static final long serialVersionUID = 1L;

    @Schema(title = "幂等操作ID")
    private String operationId;

    @Schema(title = "本地事务ID")
    private String transactionId;

    @Schema(title = "客户端ID")
    private String clientId;

    @Schema(title = "提交基准版本")
    private String baseRevision;

    @Schema(title = "任务创建时的项目代数（十进制字符串）")
    private String expectedGeneration;

    @Schema(title = "创建首份表设计文档时要求当前应用没有有效表设计文档")
    private Boolean expectedNoDesignDocuments;

    @Schema(title = "操作列表")
    private List<WorkspaceSyncOperation> operations = new ArrayList<>();

    public static WorkspaceSyncCommitCommand fromJson(JSONObject input) {
        if (input == null || !(input.get("expectedGeneration") instanceof String)) {
            String message = I18nSupport.getMessage("error.project_write.generation_required");
            throw new ObjectException(JSONObject.of("status", "rejected", "code", "PROJECT_GENERATION_REQUIRED", "retryable", false, "message", message),
                    ObjectException.DATA_VALIDATE_ERROR, message);
        }
        if (input.containsKey("expectedNoDesignDocuments")
                && !Boolean.TRUE.equals(input.get("expectedNoDesignDocuments"))) {
            String message = I18nSupport.getMessage("error.611.workspace_first_design_only");
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, message);
        }
        return input.toJavaObject(WorkspaceSyncCommitCommand.class);
    }
}
