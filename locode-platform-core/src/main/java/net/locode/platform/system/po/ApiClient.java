package net.locode.platform.system.po;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;

import java.io.Serializable;
import java.util.Date;

/**
 * M2M API 客户端。
 */
@Data
@Entity
@Table(name = "F_API_CLIENT")
@Schema(title = "API客户端")
public class ApiClient implements Serializable {

    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "CLIENT_ID")
    @Schema(title = "客户端ID")
    private String clientId;

    @Column(name = "CLIENT_SECRET_HASH")
    @Schema(title = "客户端密钥哈希")
    private String clientSecretHash;

    @Column(name = "APPLICATION_ID")
    @Schema(title = "归属应用")
    private String applicationId;

    @Column(name = "TOP_UNIT")
    @Schema(title = "归属租户")
    private String topUnit;

    @Column(name = "CLIENT_NAME")
    @Schema(title = "客户端名称")
    private String clientName;

    @Column(name = "BOUND_ROLE_CODE")
    @Schema(title = "绑定角色代码")
    private String boundRoleCode;

    @Column(name = "STATUS")
    @Schema(title = "状态", description = "T有效/F禁用")
    private String status;

    @Column(name = "CREATE_TIME")
    private Date createTime;

    @Column(name = "LAST_UPDATE_TIME")
    private Date lastUpdateTime;
}
