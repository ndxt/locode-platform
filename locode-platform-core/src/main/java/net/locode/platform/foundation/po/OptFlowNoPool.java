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
@Table(name = "f_opt_flow_no_pool")
@Schema(title = "业务流水号编码池")
public class OptFlowNoPool implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "Owner_Code")
    @Schema(title = "属主编码")
    private String ownerCode;

    @Id
    @Column(name = "Code_Code")
    @Schema(title = "编码代码")
    private String codeCode;

    @Id
    @Column(name = "Code_Date")
    @Schema(title = "编码基础日期")
    private Date codeDate;

    @Id
    @Column(name = "Cur_No")
    @Schema(title = "缓存序号")
    private Long curNo;

    @Column(name = "Create_TIME")
    @Schema(title = "创建时间")
    private Date createTime;

    public OptFlowNoPool() {
    }

    public OptFlowNoPool(String ownerCode, Date codeDate, String codeCode, Long curNo) {
        this.ownerCode = ownerCode;
        this.codeDate = codeDate;
        this.codeCode = codeCode;
        this.curNo = curNo;
    }
}
