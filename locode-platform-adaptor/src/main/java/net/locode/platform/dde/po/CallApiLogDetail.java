package net.locode.platform.dde.po;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.OrderBy;
import lombok.Data;

import java.util.Date;


/**
 * @author zhf
 */
@Data
public class CallApiLogDetail {

    @OrderBy
    @Schema(title =  "执行步骤序号")
    private Integer stepNo;

    @Schema(title =  "操作节点id")
    private String optNodeId;

    @Schema(title =  "日志类别，节点描述")
    private String logType;

    @Schema(title =  "执行开始时间")
    private Date runBeginTime;

    @Schema(title =  "执行结束时间")
    private Date runEndTime;

    @Schema(title =  "任务明细描述")
    private String logInfo;

    @Schema(title =  "成功条数")
    private Integer successPieces;

    @Schema(title =  "失败条数")
    private Integer errorPieces;

    @Schema(title = "节点状态分类")
    private String statusClass;

    @Schema(title = "输入条数")
    private Long inputPieces;

    @Schema(title = "是否由业务主动返回部分结果")
    private Boolean truncated;

    @Schema(title = "算法或实现版本")
    private String algorithmVersion;

    @Schema(title = "输出条数")
    private Long outputPieces;

    @Schema(title = "警告条数")
    private Long warningPieces;

    @Schema(title = "执行耗时毫秒")
    private Long durationMillis;

    @Schema(title = "重试次数")
    private Integer retryAttempts;

    public CallApiLogDetail(){
        successPieces = 0;
        errorPieces = 0;
    }
}
