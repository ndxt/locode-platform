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
@Table(name = "f_verify_code")
@Schema(title = "验证码")
public class VerifyCode implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "VERIFY_ID")
    @Schema(title = "ID（手机号或者邮箱）")
    private String verifyId;

    @Column(name = "RAND_CODE")
    @Schema(title = "随机码")
    private String randCode;

    @Column(name = "SEND_TIME")
    @Schema(title = "发送时间")
    private Date sendTime;

    @Column(name = "SEND_PARAMS")
    @Schema(title = "发送参数")
    private String sendParams;
}
