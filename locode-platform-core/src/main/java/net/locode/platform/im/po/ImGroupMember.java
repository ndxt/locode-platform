package net.locode.platform.im.po;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "f_im_group_member")
@Schema(title = "群聊成员")
public class ImGroupMember implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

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

    @Column(name = "role_code")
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
}
