package net.locode.platform.system.po;

import com.alibaba.fastjson2.annotation.JSONField;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;
import lombok.ToString;

import java.util.Date;

/**
 * M2M API 客户端。
 */
@Data
@Entity
@Table(name = "F_API_CLIENT")
@Schema(title = "API客户端")
public class ApiClient{

    @Id
    @Column(name = "CLIENT_ID")
    @Schema(title = "客户端ID")
    private String clientId;

    @Column(name = "CLIENT_SECRET_HASH")
    @Schema(hidden = true)
    @JSONField(serialize = false)
    @ToString.Exclude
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

    @Column(name = "CLIENT_DESC")
    @Schema(title = "客户端说明")
    private String clientDesc;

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

    @Transient
    @Schema(title = "客户端密钥", accessMode = Schema.AccessMode.WRITE_ONLY)
    @JSONField(serialize = false)
    @ToString.Exclude
    private String clientSecret;
}
