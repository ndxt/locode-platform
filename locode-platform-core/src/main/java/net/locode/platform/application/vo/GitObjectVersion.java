package net.locode.platform.application.vo;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.util.Date;

@Data
@Schema(title = "Git对象版本信息", description = "基于Git的版本历史记录，替代HistoryVersion数据库表")
public class GitObjectVersion {

    // ===== 版本标识（来自 Git commit） =====
    @Schema(title = "Git commit SHA", description = "完整的40位commit SHA，作为版本唯一标识")
    private String commitId;

    @Schema(title = "短commit SHA", description = "前7位，用于显示")
    private String shortCommitId;

    // ===== 对象定位（请求时传入，用于推导文件路径） =====
    @Schema(title = "应用ID", description = "所属应用的唯一标识", requiredMode = Schema.RequiredMode.REQUIRED)
    private String applicationId;

    @Schema(title = "模块ID", description = "所属模块ID，用于构建Git文件路径。P/I/W类型必填；D/T类型可省略（objectId即moduleId）")
    private String moduleId;

    @Schema(title = "对象类型", description = "P=页面, I=接口, W=工作流, D=需求文档, T=表结构设计",
            requiredMode = Schema.RequiredMode.REQUIRED, allowableValues = {"P", "I", "W", "D", "T"})
    private String objectType;

    @Schema(title = "对象ID", description = "pageId / optApiId / flowCode / moduleId（D和T类型时）",
            requiredMode = Schema.RequiredMode.REQUIRED)
    private String objectId;

    // ===== 文件路径（由上面字段推导，不需要前端传入） =====
    @Schema(title = "Git文件路径", description = "相对于仓库根目录的文件路径，如 modules/M001/pages/P001.json")
    private String filePath;

    // ===== 版本元数据 =====
    @Schema(title = "版本标签", description = "对应 git tag，如 v1.0、release-2024-01")
    private String versionTag;

    @Schema(title = "版本备注", description = "对应 commit message，描述本次变更内容")
    private String versionMemo;

    @Schema(title = "提交时间", description = "Git commit 时间")
    private Date createTime;

    @Schema(title = "提交人", description = "Git commit author")
    private String creator;

    @Schema(title = "租户ID")
    private String topUnit;

    // ===== 内容（按需加载） =====
    @Schema(title = "版本内容", description = "文件内容JSON字符串 或者 markdown字符串，仅在查询详情时返回")
    private String content;

    /**
     * 根据对象类型、moduleId、objectId 推导 Git 仓库内的文件路径
     */
    public String resolveFilePath() {
        if (moduleId == null || moduleId.isBlank()) {
            if ("D".equals(objectType) || "T".equals(objectType)) {
                return resolveFilePathWithModule(objectId);
            }
            throw new IllegalStateException("moduleId 不能为空");
        }
        return resolveFilePathWithModule(moduleId);
    }

    private String resolveFilePathWithModule(String mid) {
        return switch (objectType) {
            case "P" -> "modules/" + mid + "/pages/" + objectId + ".json";
            case "I" -> "modules/" + mid + "/apis/" + objectId + ".json";
            case "W" -> "modules/" + mid + "/flows/" + objectId + ".json";
            case "D" -> "modules/" + mid + "/documents/requirement.md";
            case "T" -> "modules/" + mid + "/documents/tableDesign.json";
            default -> throw new IllegalArgumentException("不支持的对象类型: " + objectType);
        };
    }
}
