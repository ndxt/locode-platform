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
@Table(name = "f_work_group")
@Schema(title = "用户组")
public class WorkGroup implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "group_id")
    @Schema(title = "组id", description = "组id")
    private String groupId;

    @Id
    @Column(name = "user_code")
    @Schema(title = "用户代码", description = "用户代码")
    @DictionaryMap(value = "userCode", fieldName = "userName")
    private String userCode;

    @Column(name = "TOP_UNIT")
    @Schema(title = "所属租户")
    private String topUnit;

    @Column(name = "role_code")
    @Schema(title = "角色", description = "角色")
    private String roleCode;

    @Column(name = "AUTH_PARAMS")
    @Schema(title = "授权参数", description = "角色作用范围")
    private String authParams;

    @Column(name = "user_order")
    @Schema(title = "排序号", description = "排序号")
    private Integer userOrder;

    @Column(name = "auth_desc")
    @Schema(title = "授权说明", description = "授权说明")
    private String authDesc;

    @Column(name = "creator")
    @Schema(title = "创建人", description = "创建人")
    private String creator;

    @Column(name = "create_time")
    @Schema(title = "创建时间", description = "创建时间")
    private Date createTime;
}
