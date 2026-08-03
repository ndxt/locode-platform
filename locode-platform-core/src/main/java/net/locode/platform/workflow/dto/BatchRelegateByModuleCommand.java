package net.locode.platform.workflow.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;
import lombok.EqualsAndHashCode;
import net.locode.platform.workflow.po.RoleRelegate;

import java.util.List;

/**
 * 按模块批量委托命令，继承委托实体，附加关联类型与模块列表。
 */
@Schema(description = "按模块批量委托命令")
@Data
@EqualsAndHashCode(callSuper = true)
public class BatchRelegateByModuleCommand extends RoleRelegate {

    @Schema(title = "关联类型，如 all 或具体模块类型")
    private String relateType;

    @Schema(title = "模块ID列表")
    private List<String> moduleIds;
}
