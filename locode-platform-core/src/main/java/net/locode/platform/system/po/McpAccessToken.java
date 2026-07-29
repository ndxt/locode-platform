package net.locode.platform.system.po;

import com.alibaba.fastjson2.annotation.JSONField;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;
import lombok.ToString;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

/**
 * Locode MCP 用户个人访问令牌。
 */
@Data
@Entity
@Table(name = "F_MCP_ACCESS_TOKEN")
@Schema(title = "MCP访问令牌")
public class McpAccessToken implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "TOKEN_ID")
    private String tokenId;

    @Column(name = "TOKEN_SECRET_HASH")
    @JSONField(serialize = false)
    @ToString.Exclude
    private String tokenSecretHash;

    @Column(name = "USER_CODE")
    private String userCode;

    @Column(name = "TOKEN_NAME")
    private String tokenName;

    @Column(name = "CLIENT_NAME")
    private String clientName;

    @Column(name = "SCOPES")
    private String scopes;

    @Column(name = "STATUS")
    private String status;

    @Column(name = "CREATE_TIME")
    private Date createTime;

    @Column(name = "EXPIRE_TIME")
    private Date expireTime;

    @Column(name = "REVOKE_TIME")
    private Date revokeTime;

    @Column(name = "LAST_USED_TIME")
    private Date lastUsedTime;

    @Column(name = "CREATE_IP")
    private String createIp;

    @Column(name = "LAST_USED_IP")
    private String lastUsedIp;
}
