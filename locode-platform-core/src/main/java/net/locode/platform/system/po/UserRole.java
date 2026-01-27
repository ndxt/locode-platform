package net.locode.platform.system.po;

import com.centit.support.algorithm.DatetimeOpt;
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
@Table(name = "F_USER_ROLE")
@Schema(title = "用户角色设定")
public class UserRole implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "USER_CODE")
    @Schema(title = "用户代码")
    @DictionaryMap(value = {"userCode", "userInfo.loginName"}, fieldName = {"userName", "loginName"})
    private String userCode;

    @Id
    @Column(name = "ROLE_CODE")
    @Schema(title = "角色代码")
    private String roleCode;

    @Column(name = "TOP_UNIT")
    @Schema(title = "所属租户")
    private String topUnit;

    @Column(name = "CHANGE_DESC")
    @Schema(title = "授予说明", description = "更改说明")
    private String changeDesc;

    @Column(name = "CREATE_TIME")
    @Schema(title = "创建时间")
    private Date createTime;

    @Column(name = "creator")
    @Schema(title = "创建人")
    private String creator;

    public UserRole(){

    }
    public UserRole(String userCode, String roleCode, String topUnit){
        this.userCode = userCode;
        this.roleCode = roleCode;
        this.topUnit = topUnit;
        this.createTime = DatetimeOpt.currentUtilDate();
    }
}
