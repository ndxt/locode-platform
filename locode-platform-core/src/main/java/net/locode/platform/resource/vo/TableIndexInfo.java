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
        StringBuilder sqlBuilder = new StringBuilder();
        //TODO case indexType
        String it = StringUtils.isBlank(indexType)? "NORMAL" : indexType.toUpperCase();
        switch (it) {
            case "UNIQUE" ->
                sqlBuilder.append("create unique index ").append(indexName).append(" on \r\n  ")
                        .append(tableName).append(" (").append(
                                StringBaseOpt.objectToString(indexFields)).append(" )");
            case "BITMAP" -> {
                if(dbType == DBType.Oracle) {
                    sqlBuilder.append("create bitmap index ").append(indexName).append(" on \r\n  ")
                            .append(tableName).append(" (").append(
                                    StringBaseOpt.objectToString(indexFields)).append(" )");
                } else {
                    sqlBuilder.append("-- 仅Oracle 支持 BITMAP 索引");
                }
            }
            case "HASH" -> {
                if(dbType == DBType.MySql) {
                    sqlBuilder.append("create index ").append(indexName).append(" using hash on \r\n  ")
                            .append(tableName).append(" (").append(
                                    StringBaseOpt.objectToString(indexFields)).append(" )");
                } else {
                    sqlBuilder.append("-- 仅MySQL 支持 HASH 索引");
                }
            }
            case "FULLTEXT" -> {
                if(dbType == DBType.MySql) {
                    sqlBuilder.append("create fulltext index ").append(indexName).append(" on \r\n  ")
                            .append(tableName).append(" (").append(
                                    StringBaseOpt.objectToString(indexFields)).append(" ) WITH PARSER ngram");
                } else {
                    sqlBuilder.append("-- 仅MySQL 支持 FULLTEXT 索引");
                }
            }
            case "NORMAL" ->
                sqlBuilder.append("create index ").append(indexName).append(" on \r\n  ")
                    .append(tableName).append(" (").append(
                            StringBaseOpt.objectToString(indexFields)).append(" )");
            default ->
                sqlBuilder.append("create index ").append(indexName).append(" on \r\n  ")
                    .append(tableName).append(" (").append(
                            StringBaseOpt.objectToString(indexFields)).append(" )");
        }

        return sqlBuilder.toString();
    }
}
