package net.locode.platform.resource.po;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.metadata.SimpleTableField;
import com.centit.support.database.metadata.TableField;
import com.centit.support.database.utils.DBType;
import com.centit.support.database.utils.FieldType;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;
import org.apache.commons.lang3.StringUtils;

import java.util.Date;

@Data
@Entity
@Table(name = "f_meta_column")
@Schema(title = "表字段 - 元数据")
public class MetaColumn  implements TableField {

    @Id
    @Column(name = "TABLE_ID")
    @Schema(title = "表ID")
    private String tableId;

    @Id
    @Column(name = "COLUMN_NAME")
    @Schema(title = "字段名")
    private String columnName;

    @Column(name = "FIELD_LABEL_NAME")
    @Schema(title = "字段展示名称")
    private String fieldLabelName;

    @Column(name = "COLUMN_LENGTH")
    @Schema(title = "字段长度")
    private Integer columnLength;

    @Column(name = "SCALE")
    @Schema(title = "字段精度")
    private Integer scale;

    @Column(name = "ACCESS_TYPE")
    @Schema(title = "存储类别", description = "字段类别.H：隐藏；R：只读；C：只能创建不能修改；N：可读写")
    private String accessType;

    @Column(name = "COLUMN_TYPE")
    @Schema(title = "字段类型")
    private String columnType;

    @Column(name = "FIELD_TYPE")
    @Schema(title = "属性类型")
    private String fieldType;

    @Column(name = "PRIMARY_KEY")
    @Schema(title = "是否主键")
    private Boolean primaryKey;

    @Column(name = "MANDATORY")
    @Schema(title = "是否必填")
    private Boolean mandatory;

    @Column(name = "LAZY_FETCH")
    @Schema(title = "是否懒加载")
    private Boolean lazyFetch;

    @Column(name = "DEFAULT_VALUE")
    @Schema(title = "字段默认值")
    private String defaultValue;

    @Column(name = "COLUMN_COMMENT")
    @Schema(title = "字段备注")
    private String columnComment;

    @Column(name = "COLUMN_ORDER")
    @Schema(title = "字段排序")
    private Integer columnOrder;

    @Column(name = "LAST_UPDATE_TIME")
    @Schema(title = "最后更新时间")
    private Date lastUpdateTime;

    @Column(name = "last_updator")
    @Schema(title = "修改人", description = "修改人")
    private String lastUpdator;

    @Column(name = "REFERENCE_TYPE")
    @Schema(title = "引用类型， 0：没有：1： 数据字典 2：JSON表达式 3：sql语句  4：复合数据字典， Y 年 M 月")
    private String referenceType;

    @Column(name = "REFERENCE_DATA")
    @Schema(title = "引用数据")
    private String referenceData;

    @Column(name = "CHECK_RULE_ID")
    @Schema(title = "校验规则ID")
    private String checkRuleId;

    @Column(name = "CHECK_RULE_PARAMS")
    @Schema(title = "校验规则参数")
    private JSONObject checkRuleParams;

    @Column(name = "AUTO_CREATE_RULE")
    @Schema(title = "自动创建规则")
    private String autoCreateRule;

    @Column(name = "AUTO_CREATE_PARAM")
    @Schema(title = "自动创建参数")
    private String autoCreateParam;

    @Column(name = "AUTO_CREATE_CONDITION")
    @Schema(title = "自动创建条件")
    private String autoCreateCondition;

    @Column(name = "SENSITIVE_TYPE")
    @Schema(title = "脱敏规则")
    private String sensitiveType;

    @Transient
    @Schema(hidden = true)
    private DBType databaseType;

    public MetaColumn() {
        this.accessType = "N";
        this.mandatory = false;
        this.lazyFetch = false;
        this.primaryKey = false;
    }

    public MetaColumn(String tableId, String columnName) {
        this();
        this.tableId = tableId;
        this.columnName = columnName;
    }

    @Schema(hidden = true)
    @Override
    public String getPropertyName() {
        return FieldType.mapPropName(this.columnName);
    }

    public MetaColumn convertFromTableField(SimpleTableField tableField){
        this.columnName = tableField.getColumnName();
        this.columnType = tableField.getColumnType();
        this.fieldType =  tableField.getFieldType();
        if(StringUtils.isNotBlank(tableField.getFieldLabelName())){
            this.fieldLabelName = tableField.getFieldLabelName();
        }
        if(StringUtils.isNotBlank(tableField.getColumnComment()) && StringUtils.isBlank(this.columnComment)){
            this.columnComment = tableField.getColumnComment();
        }
        this.columnLength = tableField.getMaxLength();
        this.scale = tableField.getScale();
        this.mandatory = tableField.isMandatory();
        this.primaryKey = tableField.isPrimaryKey();
        this.defaultValue = tableField.getDefaultValue();
        if (null == this.lazyFetch){
            this.lazyFetch = tableField.isLazyFetch();
        }
        this.accessType = StringUtils.isBlank(this.accessType) ? "N" : this.accessType;
        return this;
    }
    public Integer getColumnLength() {
        if(hasLength())
            return columnLength == null ? 0 : columnLength;
        return 0;
    }

    @Override
    @Schema(hidden = true)
    public Integer getMaxLength() {
        return this.getColumnLength();
    }

    @Override
    @Schema(hidden = true)
    public Integer getScale() {
        if(hasScale())
            return scale ==null ? 0 : scale;
        return 0;
    }


    @Override
    public String getColumnType() {
        return FieldType.mapToDatabaseType(this.columnType, this.databaseType);
    }

    /**
     * @return 是否有 not null 约束
     */
    @Override
    public boolean isMandatory() {
        return mandatory !=null && mandatory;
    }

    @Override
    public boolean isPrimaryKey() {
        return primaryKey !=null && primaryKey;
    }
    /**
     * @return 是否是懒加载；
     * 获取单个对象时，一般加载所有字段，获取列表时默认不加载lazy字段
     * 一般 lob字段为懒加载
     */
    @Override
    public boolean isLazyFetch() {
        return lazyFetch!=null && lazyFetch;
    }

    @Override
    public Class<?> getJavaType() {
        return FieldType.mapToJavaType(fieldType, scale==null? 0 : scale);
    }

    private boolean hasLength() {
        return StringUtils.equalsAnyIgnoreCase(this.fieldType, FieldType.STRING,
                FieldType.FLOAT, FieldType.DOUBLE, FieldType.MONEY, FieldType.INTEGER, FieldType.LONG,
                "decimal", "numeric", "number")
                || isDecimalColumnType(this.columnType);
    }

    private boolean hasScale() {
        return StringUtils.equalsAnyIgnoreCase(this.fieldType,
                FieldType.FLOAT, FieldType.DOUBLE, FieldType.MONEY, "decimal", "numeric", "number")
                || isDecimalColumnType(this.columnType);
    }

    private static boolean isDecimalColumnType(String columnType) {
        if (StringUtils.isBlank(columnType)) {
            return false;
        }
        String baseType = StringUtils.substringBefore(columnType, "(").trim();
        return StringUtils.equalsAnyIgnoreCase(baseType, "DECIMAL", "NUMERIC", "NUMBER");
    }
}
