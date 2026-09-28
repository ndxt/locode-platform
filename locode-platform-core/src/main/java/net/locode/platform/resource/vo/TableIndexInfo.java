package net.locode.platform.resource.vo;

import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.database.utils.DBType;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;
import org.apache.commons.lang3.StringUtils;

import java.util.List;

@Data
@Schema(title = "表索引信息", description = "数据库表的索引定义")
public class TableIndexInfo {
    @Schema(title = "索引名称", description = "数据库中的索引名")
    String indexName;

    @Schema(title = "索引类型", description = "索引类型：NORMAL-普通索引 UNIQUE-唯一索引 BITMAP-位图索引(仅Oracle) HASH-哈希索引(仅MySQL) FULLTEXT-全文索引(仅MySQL)")
    String indexType;

    @Schema(title = "索引说明", description = "索引的备注或说明")
    String indexComment;

    @Schema(title = "索引字段", description = "组成该索引的字段名列表")
    List<String> indexFields;

    public String buildCreateIndexSql(String tableName, final DBType dbType){
        if (indexName == null || !indexName.matches("[\\p{L}_][\\p{L}\\p{N}_$]*")
                || indexFields == null || indexFields.isEmpty()
                || indexFields.stream().anyMatch(f -> f == null || !f.matches("[\\p{L}_][\\p{L}\\p{N}_$]*")))
            throw new com.centit.support.common.ObjectException(com.centit.support.common.ObjectException.DATA_VALIDATE_ERROR,
                    net.locode.platform.framework.common.I18nSupport.getMessage("error.metadata.invalid_patch", "index"));
        String kind = StringUtils.defaultIfBlank(indexType, "NORMAL").toUpperCase(java.util.Locale.ROOT);
        if (!java.util.Set.of("NORMAL", "UNIQUE", "BITMAP", "HASH").contains(kind)
                || "BITMAP".equals(kind) && dbType != DBType.Oracle
                || "HASH".equals(kind) && dbType != DBType.MySql)
            throw new com.centit.support.common.ObjectException(com.centit.support.common.ObjectException.DATA_VALIDATE_ERROR,
                    net.locode.platform.framework.common.I18nSupport.getMessage("error.metadata.invalid_patch", "indexType=" + kind));
        StringBuilder sqlBuilder = new StringBuilder("create ");
        if ("UNIQUE".equals(kind)) sqlBuilder.append("unique ");
        if ("BITMAP".equals(kind)) sqlBuilder.append("bitmap ");
        sqlBuilder.append("index ").append(indexName);
        if ("HASH".equals(kind)) sqlBuilder.append(" using hash");
        sqlBuilder.append(" on ").append(tableName).append(" (").append(String.join(", ", indexFields)).append(")");
        if (StringUtils.isNotBlank(indexComment)) {
            if (dbType != DBType.MySql) throw new com.centit.support.common.ObjectException(
                    com.centit.support.common.ObjectException.DATA_VALIDATE_ERROR,
                    net.locode.platform.framework.common.I18nSupport.getMessage("error.metadata.invalid_patch", "indexComment"));
            sqlBuilder.append(" comment '").append(indexComment.replace("'", "''")).append("'");
        }
        return sqlBuilder.toString();
    }
}
