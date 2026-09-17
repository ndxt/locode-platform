package net.locode.platform.pm.po;

import com.alibaba.fastjson2.JSONObject;
import com.centit.search.annotation.ESField;
import com.centit.search.annotation.ESType;
import com.centit.search.document.ESDocument;
import com.centit.support.database.orm.GeneratorTime;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;
import org.apache.commons.lang3.StringUtils;

import java.util.Date;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Data
@Entity
@Table(name = "F_HELP_DOC")
@Schema(title = "帮助文件信息")
@ESType(indexName="help_docs", shards = 3)
public class HelpDoc implements ESDocument {

    @Id
    @Column(name = "DOC_ID")
    @ESField(type="keyword")
    @ValueGenerator(strategy = GeneratorType.UUID22, occasion = GeneratorTime.NEW)
    @Schema(title = "文档ID", description = "文档ID")
    private String docId;

    @Column(name = "APPLICATION_ID")
    @ESField(type="keyword")
    @Schema(title = "业务系统ID", description = "业务系统ID")
    private String applicationId;

    @Column(name = "DOC_TITLE")
    @ESField(type="text", query = true, highlight = true, analyzer = "ik_smart")
    @Schema(title = "文档标题", description = "文档标题")
    private String docTitle;

    @Column(name = "PARENT_DOC_ID")
    @Schema(title = "上级文档", description = "上级文档")
    @ESField(type="keyword")
    private String parentDocId;

    @Column(name = "DOC_FILE")
    @ESField(type="text", query = true, highlight = true, analyzer = "ik_smart")
    @Schema(title = "富文本 CLOB", description = "副文本 CLOB")
    @Basic(fetch = FetchType.LAZY)
    private String docFile;

    @Column(name = "TOP_UNIT")
    @ESField(type="keyword")
    @Schema(title = "所属租户")
    private String topUnit;

    @Column(name = "MODULE_ID")
    @ESField(type="keyword")
    @Schema(title = "模块，或者表", description = "模块，或者表")
    private String moduleId;

    @Column(name = "OWNER_USER")
    @Schema(title = "归属人员 null， 他有管理权", description = "归属人员 null， 他有管理权")
    private String ownerUser;

    @Column(name = "OPEN_EDIT")
    @Schema(title = "是否开放编辑，默认为true", description = "是否开放编辑，默认为true")
    private Boolean openEdit;

    @Column(name = "doc_order")
    @Schema(title = "顺序ID， 在同一层级内排序")
    private Integer docOrder;

    @Column(name = "last_updator")
    @Schema(title = "编辑人员", description = "编辑人员")
    private String lastUpdator;

    @Column(name = "last_update_time")
    @Schema(title = "编辑时间", description = "编辑时间")
    private Date lastUpdateTime;

    private String filterTag(String content) {
        String regEx_style = "<style[^>]*?>[\\s\\S]*?<\\/style>"; //定义style的正则表达式
        String regEx_html = "<[^>]+>"; //定义HTML标签的正则表达式

        Pattern p_style = Pattern.compile(regEx_style, Pattern.CASE_INSENSITIVE);
        Matcher m_style = p_style.matcher(content);
        content = m_style.replaceAll(""); //过滤style标签

        Pattern p_html = Pattern.compile(regEx_html, Pattern.CASE_INSENSITIVE);
        Matcher m_html = p_html.matcher(content);
        content = m_html.replaceAll(""); //过滤html标签

        return content.trim(); //返回文本字符串

    }

    @Override
    public String obtainDocumentId() {
        return docId;
    }

    @Override
    public JSONObject toJSONObject() {
        JSONObject object = JSONObject.from(this);
        if (StringUtils.isNotBlank(this.getDocFile())) {
            object.put("docFile", filterTag(this.getDocFile()));
        } else {
            object.put("docFile", this.getDocTitle());
        }
        return object;
    }
}
