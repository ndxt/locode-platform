package net.locode.platform.application.po;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.orm.GeneratorTime;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;

import java.util.Date;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;

@Data
@Entity
@Table(name = "F_MODULE_INFO")
@Schema(title = "业务模块")
public class ModuleInfo {

    /** 新通用模块使用完整应用 ID 的命名空间摘要；读取时使用持久化的真实 C 模块身份。 */
    public static String commonModuleId(String applicationId) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(
                    ("locode:common-module:v1\0" + applicationId).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest, 0, 16);
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException("SHA-256 is unavailable", error);
        }
    }


    @Id
    @Column(name = "MODULE_ID", length = 32)
    @Schema(title = "业务模块ID")
    @ValueGenerator(strategy = GeneratorType.UUID22, occasion = GeneratorTime.NEW)
    private String moduleId;

    @Column(name = "APPLICATION_ID", length = 32)
    @Schema(title = "归属业务系统")
    private String applicationId;

    @Column(name = "PRE_MODULE_ID", length = 32)
    @Schema(title = "上级业务模块")
    private String preModuleId;

    @Column(name = "MODULE_NAME")
    @Schema(title = "模块名称")
    private String moduleName;

    @Column(name = "MODULE_TYPE")
    @Schema(title = "模块类别 OCA", description = "业务类别 O:业务模块, C:通用模块, A:菜单模块（应用入口页面） 已废弃的类型 W:流程业务, S:实施业务")
    private String moduleType;

    @Column(name = "PAGE_CODE")
    @Schema(title = "入口页面代码")
    private String pageCode;

    @Column(name = "IS_IN_TOOLBAR")
    @Schema(title = "是否放入工具栏, 是否是菜单")
    private String isInToolbar;

    @Column(name = "ORDER_IND")
    @Schema(title = "业务顺序", description = "这个顺序只需在同一个父业务下排序")
    @OrderBy
    private Long orderInd;

    @Column(name = "Icon_uri")
    @Schema(title = "图标uri", description = "图标uri")
    private String iconUri;

    @Column(name = "MODULE_CONFIG")
    @Schema(title = "模块配置信息")
    private JSONObject moduleConfig;

    @Column(name = "MODULE_DESC")
    @Schema(title = "模块描述（备注）")
    private String moduleDesc;

    @Column(name = "CREATE_TIME")
    @Schema(title = "创建时间")
    private Date createTime;

    @Column(name = "creator")
    @Schema(title = "创建人")
    private String creator;

    @Column(name = "last_updator")
    @Schema(title = "更新人")
    private String lastUpdator;

    @Column(name = "LAST_UPDATE_TIME")
    @Schema(title = "更新时间")
    private Date lastUpdateTime;

    @Column(name = "SOURCE_ID")
    @Schema(title = "导入导出跟踪id")
    private String sourceId;

    public ModuleInfo() {
        moduleType = "O";
    }

}
