package net.locode.platform.foundation.po;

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
@Table(name = "f_opt_flow_no_info")
@Schema(title = "业务编码信息表")
public class OptFlowNoInfo implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "Owner_Code")
    @Schema(title = "属主代码")
    private String ownerCode;

    @Id
    @Column(name = "Code_Code")
    @Schema(title = "编码代码")
    private String codeCode;

    @Id
    @Column(name = "Code_Date")
    @Schema(title = "编码基础日期")
    private Date codeDate;

    @Column(name = "Cur_No")
    @Schema(title = "当前序号")
    private Long curNo;

    @Column(name = "Last_Code_TIME")
    @Schema(title = "最后编码日期")
    private Date lastCodeTime;

    @Column(name = "Create_TIME")
    @Schema(title = "创建时间")
    private Date createTime;

    public OptFlowNoInfo() {
    }

    public OptFlowNoInfo(String ownerCode, Date codeDate, String codeCode) {
        this.ownerCode = ownerCode;
        this.codeDate = codeDate;
        this.codeCode = codeCode;
    }
}
