package net.locode.platform.resource.vo;

import lombok.Data;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaRelation;
import net.locode.platform.resource.po.MetaTable;

import java.util.ArrayList;
import java.util.List;

@Data
public class MetaTableCascade {

    private String databaseType;
    private String resourceId;
    //表ID
    private String tableId;
    //表名
    private String table;
    private String tableAlias;
    private String title;
    private List<SqlColumn> tableFields;
    // 关联的表
    private List<Table> relationTable;

    public void setTableInfo(MetaTable metaTable){
        this.resourceId = metaTable.getResourceId();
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
    static
    class Table{
        String tableId;
        String table;
        String title;
        String tableAlias;
        List<RefJoinColumn> joinColumns;
    }

    @Data
    static
    class RefJoinColumn{
        String leftColumn;
        String rightColumn;
    }

    @Data
    static
    class SqlColumn {
        String title;
        String tableAlias;
        String column;
        String columnType;
    }

}
