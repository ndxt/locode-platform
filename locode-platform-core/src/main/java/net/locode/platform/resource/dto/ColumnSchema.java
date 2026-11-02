package net.locode.platform.resource.dto;

import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.database.utils.FieldType;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

/**
 * @author zhf
 */
@Data
@Schema(description = "字段结构描述")
public class ColumnSchema {

    public ColumnSchema() {
        this.fieldType = FieldType.STRING;
        this.isStatData = BooleanBaseOpt.ONE_CHAR_FALSE;
    }

    public ColumnSchema(String propertyName) {
        this.columnName = propertyName;
        this.propertyName = propertyName;
        this.fieldLabelName = propertyName;
        this.fieldType = FieldType.STRING;
        this.isStatData = BooleanBaseOpt.ONE_CHAR_FALSE;
    }

    @Schema(description = "字段名")
    String columnName;
    @Schema(description = "字段属性名")
    String propertyName;
    @Schema(description = "字段标签名（中文名）")
    String fieldLabelName;
    @Schema(description = "字段类型")
    String fieldType;
    @Schema(description = "是否为统计字段")
    String isStatData;

    public ColumnSchema duplicate() {
        ColumnSchema dup = new ColumnSchema();
        dup.columnName = this.columnName;
        dup.propertyName = this.propertyName + ":dup";
        dup.fieldLabelName = this.fieldLabelName;
        dup.fieldType = this.fieldType;
        dup.isStatData = this.isStatData;
        return dup;
    }
}
