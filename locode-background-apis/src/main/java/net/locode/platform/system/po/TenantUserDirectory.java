package net.locode.platform.system.po;

import com.centit.support.database.orm.GeneratorTime;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;
import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "f_tenant_user_directory")
@Schema(title = "租户用户目录")
public class TenantUserDirectory implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "directory_id")
    @Schema(title = "目录ID", description = "id")
    @ValueGenerator(strategy = GeneratorType.UUID22, occasion = GeneratorTime.NEW)
    private String directoryId;

    @Column(name = "directory_name")
    @Schema(title = "目录名称", description = "目录名称")
    private String directoryName;

    @Column(name = "top_unit")
    @Schema(title = "所属租户", description = "所属租户")
    private String topUnit;

    @Column(name = "directory_type")
    @Schema(title = "目录类型", description = "目录类型， 目前仅支持 LDAP")
    private String directoryType;

    @Column(name = "directory_url")
    @Schema(title = "目录地址", description = "目录地址")
    private String directoryUrl;

    @Column(name = "user_name")
    @Schema(title = "用户名", description = "登录LDAP的用户名，加密")
    private String userName;

    @Column(name = "user_pwd")
    @Schema(title = "密码", description = "登录LDAP的密码，加密")
    private String userPwd;

    @Column(name = "search_base")
    @Schema(title = "标签", description = "标签")
    private String searchBase;

    @Column(name = "default_rank")
    @Schema(title = "默认职务", description = "默认职务")
    private String defaultRank;

    @Column(name = "default_station")
    @Schema(title = "默认岗位", description = "默认岗位")
    private String defaultStation;

    @Column(name = "default_user_role")
    @Schema(title = "默认角色代码", description = "默认角色代码")
    private String defaultUserRole;

    @Column(name = "EXT_PROPS")
    @Schema(title = "扩展参数", description = "json 扩展参数")
    private String extProps;

    @Column(name = "last_update_time")
    @Schema(title = "最后修改时间")
    private Date lastUpdateTime;

    @Column(name = "last_updator")
    @Schema(title = "修改人员")
    private String lastUpdator;
}
