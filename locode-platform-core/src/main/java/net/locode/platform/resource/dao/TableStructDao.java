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
        if (tables.size() != 1) throw new com.centit.support.common.ObjectException(
                com.centit.support.common.ObjectException.DATA_VALIDATE_ERROR,
                net.locode.platform.framework.common.I18nSupport.getMessage("error.metadata.ambiguous", serviceId, tableName));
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

    public void updatePublishStatus(String tableId, String status) {
        DatabaseOptUtils.doExecuteSql(this,
                "update F_TABLE_STRUCT set PUBLISH_STATUS = ? where TABLE_ID = ?", new Object[]{status, tableId});
    }

    public TableStruct lockById(String id) {
        List<TableStruct> rows = listObjectsBySql("select * from F_TABLE_STRUCT where TABLE_ID = ? for update", new Object[]{id});
        return rows.isEmpty() ? null : rows.get(0);
    }
}
