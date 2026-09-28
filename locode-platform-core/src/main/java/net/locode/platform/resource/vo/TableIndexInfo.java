package net.locode.platform.resource.vo;

import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;
import net.locode.platform.framework.common.I18nSupport;

import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

@Data
@Schema(title = "表索引信息", description = "数据库表的普通索引或唯一索引定义")
public class TableIndexInfo {
    @Schema(title = "索引名称", description = "不带引号的索引标识符")
    String indexName;

    @Schema(title = "索引类型", description = "NORMAL-普通索引 UNIQUE-唯一索引")
    String indexType;

    @Schema(title = "索引说明", description = "草稿说明，不作为物理索引注释发布")
    String indexComment;

    @Schema(title = "索引字段", description = "按升序组成索引的有序字段名列表，不接受表达式")
    List<String> indexFields;

    public static void requireIdentifier(String value) {
        if (value == null || !value.matches("[A-Za-z_][A-Za-z0-9_]*")) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.index_identifier_invalid", value));
        }
    }

    public String buildCreateIndexSql(String tableName) {
        requireIdentifier(tableName);
        requireIdentifier(indexName);
        if (!"NORMAL".equals(indexType) && !"UNIQUE".equals(indexType)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.index_type_unsupported", indexName, indexType));
        }
        if (indexFields == null || indexFields.isEmpty()) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.index_fields_invalid", indexName));
        }
        Set<String> seen = new HashSet<>();
        for (String field : indexFields) {
            requireIdentifier(field);
            if (!seen.add(field.toLowerCase(Locale.ROOT))) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.611.index_fields_invalid", indexName));
            }
        }
        // Only portable ordinary/unique indexes are supported. Never downgrade another kind.
        return "create " + ("UNIQUE".equals(indexType) ? "unique " : "") + "index "
                + indexName + " on " + tableName + " (" + String.join(", ", indexFields) + ")";
    }
}
