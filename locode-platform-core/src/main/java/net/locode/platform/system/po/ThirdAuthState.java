package net.locode.platform.system.po;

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
@Table(name = "F_THIRD_AUTH_STATE")
@Schema(title = "第三方认证状态表")
public class ThirdAuthState implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "STATE_ID")
    @Schema(title = "状态ID", description = "状态ID")
    private String stateId;

    @Column(name = "AUTH_TYPE")
    @Schema(title = "认证类型: WX/DD/QQ/FS/SCAN", description = "认证类型: WX/DD/QQ/FS/SCAN")
    private String authType;

    @Column(name = "AUTH_ACTION")
    @Schema(title = "操作类型: BIND/LOGIN", description = "操作类型: BIND/LOGIN")
    private String authAction;

    @Column(name = "USER_CODE")
    @Schema(title = "用户ID(绑定时必填)", description = "用户ID(绑定时必填)")
    private String userCode;

    @Column(name = "CLIENT_TYPE")
    @Schema(title = "客户端类型: WEB/APP/H5", description = "客户端类型: WEB/APP/H5")
    private String clientType;

    @Column(name = "REDIRECT_URI")
    @Schema(title = "前端回调地址", description = "前端回调地址")
    private String redirectUri;

    @Column(name = "AUTH_STATUS")
    @Schema(title = "状态: P(待处理)/S(已扫描)/C(已确认)/E(过期)/F(失败)", description = "状态: P(待处理)/S(已扫描)/C(已确认)/E(过期)/F(失败)")
    private String authStatus;

    @Column(name = "THIRD_USER_ID")
    @Schema(title = "第三方用户ID", description = "第三方用户ID")
    private String thirdUserId;

    @Column(name = "THIRD_USER_INFO")
    @Schema(title = "第三方用户信息JSON", description = "第三方用户信息JSON")
    private String thirdUserInfo;

    @Column(name = "SESSION_ID")
    @Schema(title = "关联会话ID", description = "关联会话ID")
    private String sessionId;

    @Column(name = "top_unit")
    @Schema(title = "租户代码", description = "非必填")
    private String topUnit;

    @Column(name = "APPLICATION_ID")
    @Schema(title = "登录的应用代码", description = " 非必填")
    private String applicationId;

    @Column(name = "CREATE_TIME")
    @Schema(title = "创建时间")
    private Date createTime;

    @Column(name = "EXPIRE_TIME")
    @Schema(title = "失效时间")
    private Date expireTime;

    @Column(name = "LAST_UPDATE_TIME")
    @Schema(title = "最后更新时间")
    private Date lastUpdateTime;
}
