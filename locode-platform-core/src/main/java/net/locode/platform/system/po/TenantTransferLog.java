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
@Table(name = "F_TENANT_TRANSFER_LOG")
@Schema(title = "租户移交记录", description="t_tenant_business_log")
public class TenantTransferLog implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "TRANSFER_ID")
    @Schema(title = "转移ID")
    private String transferId;

    @Column(name = "TOP_UNIT")
    @Schema(title = "租户代码")
    private String topUnit;

    @Column(name = "ASSIGNOR_USER_CODE")
    @Schema(title = "转移人")
    private String assignorUserCode;

    @Column(name = "ASSIGNOR_USER_NAME")
    @Schema(title = "转移人姓名")
    private String assignorUserName;

    @Column(name = "ASSIGNEE_USER_CODE")
    @Schema(title = "受让人")
    private String assigneeUserCode;

    @Column(name = "ASSIGNEE_USER_NAME")
    @Schema(title = "受让人姓名")
    private String assigneeUserName;

    @Column(name = "BUSINESS_REASON")
    @Schema(title = "转移原因")
    private String businessReason;

    @Column(name = "TRANSFER_TIME")
    @Schema(title = "转移时间")
    private Date transferTime;
}
