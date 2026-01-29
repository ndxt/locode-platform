package net.locode.platform.resource.dao;

import com.alibaba.fastjson2.JSONArray;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.compiler.Lexer;
import com.centit.support.database.jsonmaptable.GeneralJsonObjectDao;
import com.centit.support.database.metadata.TableField;
import com.centit.support.database.orm.JpaMetadata;
import net.locode.platform.resource.po.TableStruct;
import org.apache.commons.lang3.StringUtils;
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
            while(StringUtils.equalsAny(aWord, "+", "-", ",", ".", "，", "。", "：", "=", "—")){
                if(StringUtils.equalsAny(aWord, "+","-")) {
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

    public boolean isTableNameExist(String resourceId, String tableName) {
        String sql = " SELECT COUNT(1) FROM F_TABLE_STRUCT WHERE RESOURCE_ID = ? and LOWER(TABLE_NAME) = ? ";
        return NumberBaseOpt.castObjectToInteger(DatabaseOptUtils.getScalarObjectQuery(
                this, sql, new Object[]{resourceId, tableName.toLowerCase()})) > 0;
    }

    public JSONArray statTables(String keyWords){
        return DatabaseOptUtils.listObjectsBySqlAsJson(this,
                "select a.INDUSTRY_CATEGORY, count(1) as TABLE_SUM " +
                        "from TS_PROJECT_INFO a join F_TABLE_STRUCT b on a.RESOURCE_ID=b.RESOURCE_ID " +
                        "where a.VISIBILITY ='P' and match(b.FULLTEXT_INDEX) against(? IN BOOLEAN MODE) " + // against(? IN BOOLEAN MODE)
                        "group by a.INDUSTRY_CATEGORY" ,
                new Object[] {pretreatmentQueryWord(keyWords)});
    }

    // 这个tableName 就是 tableCode 需要忽略大小写
    // listObjectsBySql 默认不包括lob字段
    public TableStruct getTableByName(String resourceId, String tableName){
        Pair<String, TableField[]> querySql =  GeneralJsonObjectDao.buildSelectSqlWithFields(
                JpaMetadata.fetchTableMapInfo(this.getPoClass()),
                null, false, "RESOURCE_ID = ? and LOWER(TABLE_NAME) = ?", false, null);

        List<TableStruct> tables = this.listObjectsBySql(querySql.getLeft(),
                new Object[] {resourceId, tableName.toLowerCase()});
        if(tables==null || tables.isEmpty())
            return null;
        return tables.get(0);
    }

    public List<TableStruct> listNeedPublishedTables(String resourceId){
        Pair<String, TableField[]> querySql =  GeneralJsonObjectDao.buildSelectSqlWithFields(
                JpaMetadata.fetchTableMapInfo(TableStruct.class),
                null, false, "RESOURCE_ID = ? and PUBLISH_STATUS <> 'S' ", false, null);

        return this.listObjectsBySql(querySql.getLeft(), new Object[] {resourceId});
    }

}
