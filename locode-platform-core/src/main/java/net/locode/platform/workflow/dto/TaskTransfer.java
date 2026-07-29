package net.locode.platform.workflow.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.util.List;

/**
 * DTO
 */
@Schema(description = "任务转移传输对象DTO")
@Data
public class TaskTransfer {
    @Schema(title =  "任务转移来源用户")
    private String fromUser;

    @Schema(title =  "任务转移目标用户")
    private String toUser;

    @Schema(title =  "操作人员，一般指当前登录用户")
    private String operatorUser;

    @Schema(title =  "转移描述可以为null")
    private String moveDesc;

    @Schema(title =  "如果是部分转移请标准转移任务的节点实例id列表")
    private List<String> nodeInstIds;

    @Schema(title =  "任务转移应用id")
    private String applicationId;

    @Schema(title =  "任务分配类型：D：通过 岗位角色 自动匹配 S：静态待办（usercode) ")
    private String taskAssigned;

    @Schema(title =  "节点归属部门")
    private String unitCode;

    @Schema(title =  "角色类别")
    private String roleType;

    @Schema(title =  "角色代码")
    private String roleCode;
}

