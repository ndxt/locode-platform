package net.locode.platform.resource.po;

import com.alibaba.fastjson2.annotation.JSONField;
import com.centit.support.algorithm.StringRegularOpt;
import com.centit.support.compiler.Lexer;
import com.centit.support.database.metadata.SimpleTableInfo;
import com.centit.support.database.metadata.TableInfo;
import com.centit.support.database.metadata.TableReference;
import com.centit.support.database.orm.GeneratorTime;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import com.centit.support.security.DesensitizeOptUtils;
import com.centit.support.security.Md5Encoder;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;
import org.apache.commons.codec.binary.Base64;
import org.apache.commons.lang3.StringUtils;

import java.nio.charset.StandardCharsets;
import java.util.*;

@Data
@Entity
@Table(name = "f_meta_table")
@Schema(title = "表 - 元数据", description="状态分为 系统/查询/更新 系统，不可以做任何操作 查询，仅用于通用查询模块，不可以更新")
public class MetaTable implements TableInfo {

    public static final String PRIMARY_KEY_PREFIX = "PK_";

    @Id
    @Column(name = "TABLE_ID")
    @Schema(title = "表ID")
    @ValueGenerator(strategy = GeneratorType.UUID22, occasion = GeneratorTime.NEW)
    private String tableId;

    @Column(name = "TABLE_LABEL_NAME")
    @Schema(title = "表名称")
    private String tableLabelName;

    @Column(name = "service_id")
    @Schema(title = "数据库代码", description = "元数据中的资源代码、数据库代码")
    private String serviceId;

    @Column(name = "TABLE_NAME")
    @Schema(title = "数据表面名")
    private String tableName;

    @Column(name = "TABLE_TYPE")
    @Schema(title = "表/视图 目前只能是表", description = "表/视图 目前只能是表")
    private String tableType;

    @Column(name = "ACCESS_TYPE")
    @Schema(title = "系统 S / R 查询(只读)/ N 新建(读写)", description = "系统 S / R 查询(只读)/ N 新建(读写)")
    private String accessType;

    @Column(name = "TABLE_COMMENT")
    @Schema(title = "表备注信息")
    private String tableComment;

    @Column(name = "last_update_time")
    @Schema(title = "最后更新时间")
    private Date lastUpdateTime;

    @Column(name = "last_updator")
    @Schema(title = "修改人", description = "修改人")
    private String lastUpdator;

    @Column(name = "FULLTEXT_SEARCH")
    @Schema(title = "全文检索文字")
    private String fulltextSearch;

    @Column(name = "WRITE_OPT_LOG")
    @Schema(title = "是否修改日志")
    private String writeOptLog;

    @Column(name = "object_title")
    @Schema(title = "对象名称")
    private String objectTitle;

    @Column(name = "table_state")
    @Schema(title = "待发布W、已发布S", description = "待发布W、已发布S")
    private String tableState;

    @Column(name = "DELETE_TAG_FIELD")
    @Schema(title = "删除标志字段名")
    private String deleteTagField;

    @Column(name = "UPDATE_CHECK_TIMESTAMP")
    @Schema(title = "更新前校验时间戳")
    private String updateCheckTimestamp;

    @Column(name = "CHECK_VERSION_FIELD")
    @Schema(title = "校验版本字段")
    private String checkVersionField;

    @Column(name = "TABLE_SUMMARY")
    @Schema(title = "表结构（数据）摘要", description = "用于AI生成sql")
    private String tableSummary;

    @OneToMany(targetEntity = MetaColumn.class)
    @JoinColumn(name = "TABLE_ID", referencedColumnName = "TABLE_ID")
    private List<MetaColumn> columns;

    @OneToMany(targetEntity = MetaRelation.class)
    @JoinColumn(name = "tableId", referencedColumnName = "parentTableId")
    //@JSONField(deserialize = false, serialize = false)
    private List<MetaRelation> relations;

    @OneToMany(targetEntity = MetaRelation.class)
    @JoinColumn(name = "tableId", referencedColumnName = "childTableId")
    //@JSONField(deserialize = false, serialize = false)
    private List<MetaRelation> parents;

    /**
     * 保存表结构前调用
     * 生成表结构摘要, 用与AI，必须在 获取列信息之后调用
     */
    public void makeTableSummary(){
        StringBuilder textBuilder =
                new StringBuilder(tableName).append(" ").append(tableLabelName).append(" ").append(tableComment).append(";");
        if(this.columns != null){
            for(MetaColumn col : this.columns){
                textBuilder.append(" ").append(col.getFieldLabelName());
                if(StringUtils.isNotBlank(col.getColumnComment())) {
                    textBuilder.append(" ").append(col.getColumnComment()).append(";");
                }
            }
        }
        tableSummary = textBuilder.toString();
        if(tableSummary.length()>1980){
            tableSummary = tableSummary.substring(0, 1980);
        }
    }

    @Override
    @Schema(hidden = true)
    @JSONField(serialize = false)
    public String getPkName() {
        return PRIMARY_KEY_PREFIX + this.tableLabelName;
    }

    @Override
    @Schema(hidden = true)
    public String getSchema() {
        return null;
    }

    /**
     * @return 默认排序语句
     */
    @Override
    @Schema(hidden = true)
    public String getOrderBy() {
        return null;
    }

    @Override
    public MetaColumn findFieldByName(String name) {
        if (this.columns == null) {
            return null;
        }

        for (MetaColumn c : this.columns) {
            if (c.getPropertyName().equals(name)) {
                return c;
            }
        }

        for (MetaColumn c : this.columns) {
            if (c.getColumnName().equalsIgnoreCase(name)) {
                return c;
            }
        }
        return null;
    }

    public boolean hasGeneratedKeys(){
        for (MetaColumn c : this.columns) {
            if ("A".equals(c.getAutoCreateRule()) && c.isPrimaryKey()) {
                return true;
            }
        }
        return false;
    }

    public MetaColumn fetchGeneratedKey(){
        for (MetaColumn column : this.columns) {
            if ("A".equals(column.getAutoCreateRule()) && column.isPrimaryKey()) {
                return column ;
            }
        }
        return null;
    }

    @Override
    public MetaColumn findFieldByColumn(String name) {
        if (this.columns == null) {
            return null;
        }
        for (MetaColumn c : this.columns) {
            if (c.getColumnName().equalsIgnoreCase(name)) {
                return c;
            }
        }

        for (MetaColumn c : this.columns) {
            if (c.getPropertyName().equals(name)) {
                return c;
            }
        }
        return null;
    }

    @Override
    @Schema(hidden = true)
    @JSONField(serialize = false)
    public List<MetaColumn> getColumns() {
        return this.columns;
    }

    public void addColumn(MetaColumn col) {
         if(this.columns == null){
             this.columns = new ArrayList<>();
         }
         col.setTableId(this.tableId);
         this.columns.add(col);
    }

    @Override
    @Schema(hidden = true)
    @JSONField(serialize = false)
    public List<? extends TableReference> getReferences() {
        return this.relations;
    }

    @Override
    @Schema(hidden = true)
    public String getTableLabelName() {
        return this.tableLabelName;
    }

    public final List<String> extraVersionFields() {
        if(StringUtils.isBlank(this.checkVersionField))
            return null;
        String[] ss = StringUtils.split(this.checkVersionField, ",");
        if(ss == null)
            return null;
        List<String> fields = new ArrayList<>(ss.length+1);
        for(String s : ss){
            if(StringUtils.isNotBlank(s)){
                fields.add(s.trim());
            }
        }
        return fields;
    }

    public final Map<String, Object> extraDeleteTag() {
        Map<String, Object> params = new HashMap<>();
        Lexer lexer = new Lexer(this.deleteTagField);
        String field = lexer.getAWord();
        while(StringUtils.isNotBlank(field)){
            String aWord = lexer.getAWord();
            String defaultValue = "1";
            if("=".equals(aWord)){
                aWord = lexer.getAWord();
                if(StringUtils.isNotBlank(aWord)){
                    //去掉 字符串常量的 引号
                    defaultValue = StringRegularOpt.trimString(aWord);
                    aWord = lexer.getAWord();
                }
            }
            MetaColumn mc = this.findFieldByColumn(field);
            if(mc !=null) {
                params.put(mc.getPropertyName(), defaultValue);
            }
            if(StringUtils.equalsAny(aWord, ",","&")){
                field = lexer.getAWord();
            } else {
                break;
            }
        }
        return params;
    }

    public Map<String, DesensitizeOptUtils.SensitiveTypeEnum> fetchDesensitizeOpt() {
        Map<String, DesensitizeOptUtils.SensitiveTypeEnum> optMap = new HashMap<>();
        if (this.columns == null) {
            return optMap;
        }
        for (MetaColumn c : this.columns) {
            DesensitizeOptUtils.SensitiveTypeEnum desenOpt = DesensitizeOptUtils.mapSensitiveType(c.getSensitiveType());
            if(DesensitizeOptUtils.SensitiveTypeEnum.NONE != desenOpt){
                optMap.put(c.getPropertyName(), desenOpt);
            }
        }
        return optMap;
    }

    public MetaTable convertFromDbTable(SimpleTableInfo tableInfo) {
        this.tableName = tableInfo.getTableName();
        if (StringUtils.isNotBlank(tableInfo.getTableLabelName())) {
            this.tableLabelName = tableInfo.getTableLabelName();
        }
        if (StringUtils.isNotBlank(tableInfo.getTableComment())) {
            this.tableComment = tableInfo.getTableComment();
        }
        this.tableType = tableInfo.getTableType();
        this.accessType = StringUtils.isBlank(this.accessType) ? "N" : this.accessType;
        return this;
    }

    /**
     * 基于业务键生成确定性的表ID。
     * <p>用 service_id + ":" + table_name(大写) 连接后做 MD5 散列，再 Base64URLSafe 编码取前 22 位。
     * <p>保证同一张表（相同 service_id + table_name）反向工程生成的 tableId 一致，
     * 使数据库主键约束（TABLE_ID）成为反向工程的天然防重防线。
     * <p>table_name 统一转大写，与 syncDb 中 compareMetaBetweenDbTables 的大小写不敏感比对策略保持一致。
     * 编码方式与 UuidOpt.uuidToBase64String 一致（16字节 MD5 → Base64URLSafe 22字符），与 UUID22 格式兼容。
     *
     * @param serviceId 数据库代码（service_id）
     * @param tableName 物理表名
     * @return 22 字符的确定性 tableId
     */
    public static String deterministicTableId(String serviceId, String tableName) {
        String key = (serviceId == null ? "" : serviceId)
            + ":" + (tableName == null ? "" : tableName.toUpperCase(Locale.ROOT));
        byte[] md5 = Md5Encoder.rawEncode(key.getBytes(StandardCharsets.UTF_8));
        return new String(Base64.encodeBase64URLSafe(md5), 0, 22);
    }
}
