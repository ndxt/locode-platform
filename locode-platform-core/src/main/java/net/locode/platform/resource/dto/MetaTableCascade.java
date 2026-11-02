package net.locode.platform.resource.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaRelation;
import net.locode.platform.resource.po.MetaTable;

import java.util.ArrayList;
import java.util.List;

@Data
@Schema(title = "元数据表级联信息", description = "包含表结构、字段和关联表的完整元数据信息")
public class MetaTableCascade {

    @Schema(title = "数据库类型", description = "如 MySQL、Oracle、PostgreSQL 等")
    private String databaseType;

    @Schema(title = "资源ID", description = "所属资源的唯一标识")
    private String resourceId;

    @Schema(title = "表ID", description = "元数据表的唯一标识")
    private String tableId;

    @Schema(title = "表名", description = "数据库中的表名")
    private String table;

    @Schema(title = "表别名", description = "表的别名，用于 SQL 查询中")
    private String tableAlias;

    @Schema(title = "表标题", description = "表的中文名称或显示标题")
    private String title;

    @Schema(title = "表字段列表", description = "该表包含的所有字段信息")
    private List<SqlColumn> tableFields;

    @Schema(title = "关联表列表", description = "与该表有关联关系的其他表")
    private List<Table> relationTable;

    public void setTableInfo(MetaTable metaTable){
        this.resourceId = metaTable.getServiceId();
        this.table = metaTable.getTableName();
        this.tableId = metaTable.getTableId();
        this.title = metaTable.getTableLabelName();
    }

    public void addRelationTable(MetaTable metaTable, MetaRelation relation, String tableAlias){
        if(this.relationTable == null){
            this.relationTable = new ArrayList<>();
        }
        Table table = new Table();
        table.setTable(metaTable.getTableName());
        table.setTitle(metaTable.getTableLabelName());
        table.setTableId(metaTable.getTableId());
        table.setTableAlias(tableAlias);

        table.setJoinColumns(new ArrayList<>());
        relation.getReferenceColumns().forEach((key, value) -> {
            RefJoinColumn joinColumn = new RefJoinColumn();
            joinColumn.setLeftColumn(key);
            joinColumn.setRightColumn(value);
            table.getJoinColumns().add(joinColumn);
        });
        this.relationTable.add(table);
    }

    public void setTableFields(List<MetaColumn> columns) {
        if (this.tableFields == null) {
            this.tableFields = new ArrayList<>();
        }
        for (MetaColumn metaColumn : columns) {
            SqlColumn column = new SqlColumn();
            column.setColumn(metaColumn.getColumnName());
            column.setTitle(metaColumn.getFieldLabelName());
            column.setColumnType(metaColumn.getColumnType());
            tableFields.add(column);
        }
    }

    @Data
    @Schema(title = "关联表信息", description = "表示与主表有关联关系的表")
    static
    class Table{
        @Schema(title = "表ID", description = "关联表的唯一标识")
        String tableId;

        @Schema(title = "表名", description = "关联表的数据库表名")
        String table;

        @Schema(title = "表标题", description = "关联表的中文名称")
        String title;

        @Schema(title = "表别名", description = "关联表在 SQL 中的别名")
        String tableAlias;

        @Schema(title = "关联列", description = "主表与关联表的列对应关系")
        List<RefJoinColumn> joinColumns;
    }

    @Data
    @Schema(title = "关联列信息", description = "表示两个表之间的列对应关系")
    static
    class RefJoinColumn{
        @Schema(title = "左侧列", description = "主表中的列名")
        String leftColumn;

        @Schema(title = "右侧列", description = "关联表中的列名")
        String rightColumn;
    }

    @Data
    @Schema(title = "SQL 列信息", description = "表示表中的一个字段")
    static
    class SqlColumn {
        @Schema(title = "列标题", description = "字段的中文名称或显示标题")
        String title;

        @Schema(title = "表别名", description = "该字段所属表的别名")
        String tableAlias;

        @Schema(title = "列名", description = "数据库中的列名")
        String column;

        @Schema(title = "列类型", description = "数据库列的数据类型，如 VARCHAR、INT、DATETIME 等")
        String columnType;
    }

}
