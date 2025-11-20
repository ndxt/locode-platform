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
@Table(name = "f_i18n_messages")
@Schema(title = "国际化信息资源")
public class I18nMessages implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "APPLICATION_ID")
    @Schema(title = "应用ID", description = "应用ID")
    private String applicationId;

    @Column(name = "MSG_KEY")
    @Schema(title = "标签ID", description = "标签ID")
    private String msgKey;

    @Column(name = "MSG_VALUE")
    @Schema(title = "标签文本", description = "标签文本")
    private String msgValue;

    @Column(name = "last_update_time")
    @Schema(title = "最后更新时间", description = "最后更新时间")
    private Date lastUpdateTime;

    @Column(name = "updator")
    @Schema(title = "更新人员", description = "更新人员")
    private String updator;
}
