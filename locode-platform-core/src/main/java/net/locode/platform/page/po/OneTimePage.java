package net.locode.platform.page.po;

import com.centit.support.database.orm.GeneratorTime;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;

import java.util.Date;

@Data
@Entity
@Table(name = "F_ONE_TIME_PAGE")
@Schema(title = "生成式页面（一次性页面）", description="Generative Page 生成式页面（一次性页面）")
public class OneTimePage {
    @Id
    @Column(name = "page_id")
    @Schema(title = "页面ID")
    @ValueGenerator(strategy = GeneratorType.UUID22, occasion = GeneratorTime.NEW)
    private String pageId;

    @Column(name = "top_unit")
    @Schema(title = "租户")
    private String topUnit;

    @Column(name = "REL_MSG_ID")
    @Schema(title = "关联消息")
    private String relMsgId;

    @Column(name = "REL_ENTITY_ID")
    @Schema(title = "发起人", description = "发起人 userCode（个人助理=用户本人；群助手=群内发起人）")
    private String relEntityId;

    @Column(name = "IS_ACCEPT")
    @Schema(title = "是否接受")
    private Boolean isAccept;

    @Column(name = "PAGE_TYPE")
    @Schema(title = "页面类别", description = "P 个人助理 G 群聊助手")
    private String pageType;

    @Column(name = "page_name")
    @Schema(title = "页面名称")
    private String pageName;

    @Column(name = "PAGE_CONTENT")
    @Schema(title = "页面内容")
    private String pageContent;

    @Column(name = "PAGE_DESC")
    @Schema(title = "页面描述")
    private String pageDesc;

    @Column(name = "create_TIME")
    @Schema(title = "生成时间")
    private Date createTime;

    @Column(name = "CREATOR")
    @Schema(title = "生成人员")
    private String creator;
}
