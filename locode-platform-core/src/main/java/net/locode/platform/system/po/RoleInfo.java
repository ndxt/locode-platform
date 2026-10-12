package net.locode.platform.system.po;

import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;
import net.locode.platform.framework.dictionary.ConstValueRepo;

import java.util.Date;
import java.util.Objects;

@Data
@Entity
@Table(name = "F_ROLE_INFO")
@Schema(title = "角色信息")
public class RoleInfo {

    @Id
    @Column(name = "ROLE_CODE")
    @Schema(title = "角色代码")
    @ValueGenerator(strategy = GeneratorType.RANDOM_ID, value = "9:R")
    private String roleCode;

    @Column(name = "ROLE_NAME")
    @Schema(title = "角色名称")
    private String roleName;

    @Column(name = "ROLE_TYPE")
    @Schema(title = "角色类别", description = "角色的类别 F: 系统内置的  D: 租户（机构）角色  S:业务系统角色" +
            "//预留 G:全局的   I :虚拟的，代表全部，用于查询 , A 代表所有")
    private String roleType;

    @Column(name = "TOP_UNIT")
    @Schema(title = "所属租户")
    private String topUnit;

    @Column(name = "APPLICATION_ID")
    @Schema(title = "业务系统ID")
    private String applicationId;

    @Column(name = "ROLE_DESC")
    @Schema(title = "角色说明")
    private String roleDesc;

    @Column(name = "creator")
    @Schema(title = "创建人")
    private String creator;

    @Column(name = "create_time")
    @Schema(title = "创建时间")
    private Date createTime;

    @Column(name = "last_updator")
    @Schema(title = "最后更新人")
    private String lastUpdator;

    @Column(name = "last_update_time")
    @Schema(title = "最后更新时间")
    private Date lastUpdateTime;

    public boolean isAssignableToApplication(String targetApplicationId, String targetTopUnit) {
        boolean unbound = applicationId == null || applicationId.isEmpty();
        if (ConstValueRepo.ROLE_CODE_PUBLIC.equals(roleCode) || ConstValueRepo.ROLE_CODE_ANONYMOUS.equals(roleCode)) {
            return "F".equals(roleType) && ConstValueRepo.SYSTEM_TENANT_TOP_UNIT.equals(topUnit) && unbound;
        }
        return Objects.equals(targetTopUnit, topUnit)
                && ("S".equals(roleType) && Objects.equals(targetApplicationId, applicationId)
                    || "D".equals(roleType) && unbound);
    }
}
