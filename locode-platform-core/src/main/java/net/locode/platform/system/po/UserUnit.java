package net.locode.platform.system.po;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.database.orm.GeneratorTime;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.dictionary.DictionaryMap;
import org.apache.commons.lang3.StringUtils;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "F_USER_UNIT")
@Schema(title = "用户所属机构", description="同一个人可能在多个部门担任不同的职位")
public class UserUnit implements Serializable {
    public static final String MAX_XZ_RANK = "ZZZZZZZZZ";

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "USER_UNIT_ID")
    @Schema(title = "用户机构编码")
    @ValueGenerator(strategy = GeneratorType.UUID22, occasion = GeneratorTime.NEW)
    private String userUnitId;

    @Column(name = "UNIT_CODE")
    @Schema(title = "机构代码")
    @DictionaryMap(value = "unitCode", fieldName = "unitName")
    private String unitCode;

    @Column(name = "USER_CODE")
    @Schema(title = "用户代码")
    @DictionaryMap(value = "userCode", fieldName = "userName")
    private String userCode;

    @Column(name = "TOP_UNIT")
    @Schema(title = "顶级机构")
    private String topUnit;

    @Column(name = "USER_STATION")
    @Schema(title = "岗位")
    @DictionaryMap(fieldName="userStationText", value = ConstValueRepo.DATA_CATALOG_STATION)
    private String userStation;

    @Column(name = "USER_RANK")
    @Schema(title = "职务", description = "RANK 代码不是 0开头的可以进行授予")
    @DictionaryMap(fieldName="userRankText", value = ConstValueRepo.DATA_CATALOG_RANK)
    private String userRank;

    @Column(name = "POST_RANK")
    @Schema(title = "职级")
    @DictionaryMap(fieldName="userPostText", value = ConstValueRepo.DATA_CATALOG_POSTRANK)
    private String postRank;

    @Column(name = "REL_TYPE")
    @Schema(title = "关联类型", description = "T：为主， F：兼职，I，O")
    @DictionaryMap(fieldName="relTypeText", value = ConstValueRepo.DATA_CATALOG_REL_TYPE)
    private String relType;

    @Column(name = "USER_ORDER")
    @Schema(title = "用户排序")
    private Long userOrder;

    @Column(name = "RANK_MEMO")
    @Schema(title = "备注", description = "任职备注")
    private String rankMemo;

    @Column(name = "last_updator")
    @Schema(title = "更新人")
    private String lastUpdator;

    @Column(name = "LAST_UPDATE_TIME")
    @Schema(title = "更新时间")
    private Date lastUpdateTime;

    public void copyForm(TenantMemberApply tenantMemberApply) {
        this.setTopUnit(tenantMemberApply.getTopUnit());
        this.setUserCode(tenantMemberApply.getUserCode());
        this.setUnitCode(tenantMemberApply.getUnitCode());
        this.setUserStation(StringUtils.isBlank(tenantMemberApply.getUserStation())?"PT":tenantMemberApply.getUserStation());
        this.setUserRank(StringUtils.isBlank(tenantMemberApply.getUserRank())?"YG":tenantMemberApply.getUserRank());
        this.setPostRank(tenantMemberApply.getPostRank());
        this.setRelType("T");
        this.setLastUpdator(tenantMemberApply.getInviterUserCode());
        this.setLastUpdateTime(DatetimeOpt.currentUtilDate());
    }
}
