package net.locode.platform.application.po;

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
@Table(name = "f_history_version")
@Schema(title = "历史版本信息")
public class HistoryVersion implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "history_id")
    @Schema(title = "主键id", description = "主键id")
    private String historyId;

    @Id
    @Column(name = "relation_id")
    @Schema(title = "关联表id", description = "关联表id")
    private String relationId;

    @Column(name = "application_id")
    @Schema(title = "业务系统ID", description = "应用id")
    private String applicationId;

    @Column(name = "type")
    @Schema(title = "类型 1：工作流 2：页面设计 3：api网关", description = "类型 1：工作流 2：页面设计 3：api网关")
    private String type;

    @Column(name = "history_sha")
    @Schema(title = "版本校验码")
    private String historySha;

    @Column(name = "content")
    @Schema(title = "内容", description = "内容")
    private String content;

    @Column(name = "label")
    @Schema(title = "标签", description = "标签")
    private String label;

    @Column(name = "memo")
    @Schema(title = "备注", description = "备注")
    private String memo;

    @Column(name = "push_time")
    @Schema(title = "提交时间", description = "提交时间")
    private Date pushTime;

    @Column(name = "push_user")
    @Schema(title = "提交人", description = "提交人")
    private String pushUser;

}
