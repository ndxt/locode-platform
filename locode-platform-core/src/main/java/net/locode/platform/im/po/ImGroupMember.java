package net.locode.platform.im.po;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.po.WorkGroup;
import org.apache.commons.lang3.StringUtils;

import java.util.Date;

@Data
@Entity
@Table(name = "f_im_group_member")
@Schema(title = "群聊成员")
public class ImGroupMember {

    @Id
    @Column(name = "GROUP_ID", nullable = false, length = 32)
    @Schema(title = "群组ID")
    private String groupId;

    @Id
    @Column(name = "USER_CODE", nullable = false, length = 32)
    @Schema(title = "群成员")
    private String userCode;

    @Column(name = "GROUP_MEMO", length = 200)
    @Schema(title = "用户对群的备注")
    private String groupMemo;

    @Column(name = "ROLE_CODE")
    @Schema(title = "角色", description = "角色: O : owner , M : master, U : user")
    private String roleCode;

    @Column(name = "GROUP_ALIAS", length = 100)
    @Schema(title = "用户在群中的昵称")
    private String groupAlias;

    @Column(name = "JOIN_TIME", nullable = false)
    @Schema(title = "用户加入时间")
    private Date joinTime;

    @Column(name = "LAST_READ_TIME")
    @Schema(title = "最后阅读时间")
    private Date lastReadTime;

    /**
     * 工作组成员临时映射为展示对象（不落库）。roleCode 无对应体系，默认按普通成员展示。
     */
    public static ImGroupMember from(WorkGroup workGroup) {
        ImGroupMember member = new ImGroupMember();
        member.setGroupId(workGroup.getGroupId());
        member.setUserCode(workGroup.getUserCode());
        member.setGroupMemo(workGroup.getAuthDesc());
        if(StringUtils.equalsAny(workGroup.getRoleCode(),
                ConstValueRepo.GROUP_ROLE_TENANT_OWNER,
                ConstValueRepo.GROUP_ROLE_TENANT_ADMIN,
                ConstValueRepo.GROUP_ROLE_PROJECT_MANAGER)){
            member.setRoleCode("M");
        }else {
            member.setRoleCode("U");
        }
        member.setJoinTime(workGroup.getCreateTime());
        return member;
    }

    /**
     * 机构成员临时映射为展示对象（不落库）。UserUnit 无加入时间字段，用最后更新时间近似；
     * roleCode 无对应体系，默认按普通成员展示。
     */
    public static ImGroupMember from(UserUnit userUnit) {
        ImGroupMember member = new ImGroupMember();
        member.setGroupId(userUnit.getUnitCode());
        member.setUserCode(userUnit.getUserCode());
        member.setGroupMemo(userUnit.getRankMemo());
        member.setRoleCode("U");
        member.setJoinTime(userUnit.getLastUpdateTime());
        return member;
    }

}
