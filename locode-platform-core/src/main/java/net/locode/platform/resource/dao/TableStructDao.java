package net.locode.platform.resource.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.compiler.Lexer;
import com.centit.support.database.jsonmaptable.GeneralJsonObjectDao;
import com.centit.support.database.metadata.TableField;
import com.centit.support.database.orm.JpaMetadata;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.po.TableStruct;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.apache.commons.lang3.tuple.Pair;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public class TableStructDao extends BaseDaoImpl<TableStruct, String> {

    public static String pretreatmentQueryWord(String strQuery){
        Lexer lexer = new Lexer(strQuery);
        String aWord = lexer.getAWord();
        StringBuilder sQuery = new StringBuilder();
        int words = 0;
        while (StringUtils.isNotBlank(aWord)){
            String sopt ="+";
            while(Strings.CS.equalsAny(aWord, "+", "-", ",", ".", "，", "。", "：", "=", "—")){
                if(Strings.CS.equalsAny(aWord, "+","-")) {
                    sopt = aWord;
                }
                aWord = lexer.getAWord();
            }
            if(StringUtils.isNotBlank(aWord)){
                if(words>0){
                    sQuery.append(" ");
                }
                sQuery.append(sopt).append(aWord);
                words ++;
            }
            aWord = lexer.getAWord();
        }
        return sQuery.toString();
    }

    public boolean isTableNameExist(String serviceId, String tableName) {
        String sql = " SELECT COUNT(1) FROM F_TABLE_STRUCT WHERE service_id = ? and LOWER(TABLE_NAME) = ? ";
        return NumberBaseOpt.castObjectToInteger(DatabaseOptUtils.getScalarObjectQuery(
                this, sql, new Object[]{serviceId, tableName.toLowerCase()})) > 0;
    }


    // 这个tableName 就是 tableCode 需要忽略大小写
    // listObjectsBySql 默认不包括lob字段
    public TableStruct getTableByName(String serviceId, String tableName){
        Pair<String, TableField[]> querySql =  GeneralJsonObjectDao.buildSelectSqlWithFields(
                JpaMetadata.fetchTableMapInfo(this.getPoClass()),
                null, false, "service_id = ? and LOWER(TABLE_NAME) = ?", false, null);

        List<TableStruct> tables = this.listObjectsBySql(querySql.getLeft(),
                new Object[] {serviceId, tableName.toLowerCase()});
        if(tables==null || tables.isEmpty())
            return null;
        return tables.get(0);
    }

    public List<TableStruct> listNeedPublishedTables(String serviceId){
        Pair<String, TableField[]> querySql =  GeneralJsonObjectDao.buildSelectSqlWithFields(
                JpaMetadata.fetchTableMapInfo(TableStruct.class),
                null, false, "service_id = ? and PUBLISH_STATUS <> 'S' ", false, null);

        return this.listObjectsBySql(querySql.getLeft(), new Object[] {serviceId});
    }

    public void resetTableStruct2New(String tableId){
        DatabaseOptUtils.doExecuteSql(this,
                "update F_TABLE_STRUCT set PUBLISH_STATUS = 'N' where TABLE_ID = ?",
                new Object[]{tableId});
    }

    public void mergeMetaTable(MetaTable metaTable){
        TableStruct tableStruct = this.getObjectById(metaTable.getTableId());
        if(tableStruct==null) {
            tableStruct = new TableStruct();
            tableStruct.copyMetaTable(metaTable);
            this.saveNewObject(tableStruct);
        }
        tableStruct.copyMetaTable(metaTable);
        // 物理表反向同步到元数据后，表结构草稿与真实库已经一致。
        tableStruct.setPublishStatus("S");
        this.updateObject(tableStruct);
    }
}
