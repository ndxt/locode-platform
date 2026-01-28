package net.locode.platform.system.po;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;
import net.locode.platform.framework.dictionary.DictionaryMap;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "f_tenant_member_apply")
@Schema(title = "用户加入租户申请", description="t_tenant_member_apply")
public class TenantMemberApply implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "user_code")
    @Schema(title = "用户代码")
    @DictionaryMap(value = {"userCode", "userInfo.loginName"}, fieldName = {"userName", "loginName"})
    private String userCode;

    @Id
    @Column(name = "top_unit")
    @Schema(title = "租户代码")
    private String topUnit;

    @Column(name = "inviter_user_code")
    @Schema(title = "申请人")
    private String inviterUserCode;

    @Column(name = "apply_type")
    @Schema(title = "申请类型, U：用户申请加入租户， T 租户邀请用户")
    private String applyType;

    @Column(name = "apply_time")
    @Schema(title = "申请时间")
    private Date applyTime;

    @Column(name = "apply_state")
    @Schema(title = "申请状态, A 申请中 apply， R 拒绝 reject ， C 接受 Accept ，D delete 撤销（soft delete 删除） ")
    private String applyState;

    @Column(name = "apply_remark")
    @Schema(title = "申请说明")
    private String applyRemark;

    @Column(name = "approve_remark")
    @Schema(title = "答复说明")
    private String approveRemark;

    @Column(name = "unit_code")
    @Schema(title = "加入机构")
    @DictionaryMap(value = "unitCode", fieldName = "unitName")
    private String unitCode;

    @Column(name = "user_station")
    @Schema(title = "加入的岗位")
    private String userStation;

    @Column(name = "user_rank")
    @Schema(title = "加入的职务")
    private String userRank;

    @Column(name = "POST_RANK")
    @Schema(title = "职级")
    private String postRank;
}
