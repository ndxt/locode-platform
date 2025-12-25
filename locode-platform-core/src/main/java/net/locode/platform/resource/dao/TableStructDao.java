package net.locode.platform.resource.dao;

import com.alibaba.fastjson2.JSONArray;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.compiler.Lexer;
import com.centit.support.database.jsonmaptable.GeneralJsonObjectDao;
import com.centit.support.database.metadata.TableField;
import com.centit.support.database.orm.JpaMetadata;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.resource.po.TableStruct;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.tuple.Pair;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Map;

@Repository
public class TableStructDao extends BaseDaoImpl<TableStruct, String> {

    @Override
    public Map<String, String> getFilterField() {
        /*Map<String, String> filterField = new HashMap<>();
        filterField.put("fulltextIndex" , "match(FULLTEXT_INDEX) against(:fulltextIndex)");
        return filterField;*/
        return null;
    }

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


    public JSONArray searchTables(String keyWords, String industryCategory, PageDesc pageDesc){
        /**
         * 目前只做MySql的版本
         */
        int offset = pageDesc.getRowStart(), maxsize = pageDesc.getPageSize();
        String sql = "select b.TABLE_ID, b.RESOURCE_ID, a.PROJECT_NAME, b.TABLE_TYPE, b.TABLE_NAME, b.TABLE_LABEL_NAME, " +
                "b.TABLE_COMMENT, b.CREATOR_CODE, b.CREATOR_NAME, b.LAST_UPDATE_TIME " +
                "from TS_PROJECT_INFO a join F_TABLE_STRUCT b on a.RESOURCE_ID=b.RESOURCE_ID " +
                "where a.VISIBILITY ='P' and match(b.FULLTEXT_INDEX) against(? IN BOOLEAN MODE) "; // against(? IN BOOLEAN MODE)
        String  limitSql =  offset > 0 ? " limit " + offset+ "," + maxsize: " limit " + maxsize;
        String orderBySql =  " order by a.SORT_SCORE desc ";

        JSONArray jsonArray = null;
        if(StringUtils.isBlank(industryCategory)) {
            jsonArray = DatabaseOptUtils.listObjectsBySqlAsJson(this,
                    sql + orderBySql + limitSql,
                    new Object[]{pretreatmentQueryWord(keyWords)});
        } else {
            jsonArray = DatabaseOptUtils.listObjectsBySqlAsJson(this,
                    sql + " and a.INDUSTRY_CATEGORY = ?" + orderBySql + limitSql,
                    new Object[]{pretreatmentQueryWord(keyWords) , industryCategory});
        }
        // total size 应该从前端代入，没有必要在查一次
        int returnObject =  jsonArray==null? 0: jsonArray.size();
        if(returnObject<maxsize){
            pageDesc.setTotalRows(offset + returnObject);
        } else {
            if(offset + returnObject + 1 > pageDesc.getTotalRows()){
                pageDesc.setTotalRows(offset + returnObject + 1);
            }
        }
        return jsonArray;
    }

    public void deleteProjectTable(String resourceId) {
        super.deleteObjectsByProperties(CollectionsOpt.createHashMap("resourceId", resourceId));
    }

    // 这个tableName 就是 tableCode 需要忽略大小写
    // listObjectsBySql 默认不包括lob字段
    public TableStruct getTableByName(String resourceId, String tableName){
        Pair<String, TableField[]> querySql =  GeneralJsonObjectDao.buildSelectSqlWithFields(
                JpaMetadata.fetchTableMapInfo(this.getPoClass()),
                null, false, "RESOURCE_ID = ? and LOWER(TABLE_NAME) = ?", false, null);

        List<TableStruct> tables = this.listObjectsBySql(querySql.getLeft(),
                new Object[] {resourceId, tableName.toLowerCase()});
        if(tables==null || tables.size()<1)
            return null;
        return tables.get(0);
    }

    public List<TableStruct> listProjectTableWithColumn(String resourceId){
        Pair<String, TableField[]> querySql =  GeneralJsonObjectDao.buildSelectSqlWithFields(
                JpaMetadata.fetchTableMapInfo(this.getPoClass()),
                null, false, "RESOURCE_ID = ?", false, null);

        return this.listObjectsBySql(querySql.getLeft(), new Object[] {resourceId});
    }

    public List<TableStruct> listTablesByIds(List<String> tableIds){
        Pair<String, TableField[]> querySql =  GeneralJsonObjectDao.buildSelectSqlWithFields(
                JpaMetadata.fetchTableMapInfo(this.getPoClass()),
                null, false, "TABLE_ID in (:ids)", false, null);

        return this.listObjectsBySql(querySql.getLeft(), CollectionsOpt.createHashMap("ids",tableIds));
    }

    public TableStruct mergeTable(TableStruct ts, String resourceId) {
        //复制表
        TableStruct dbTS = this.getTableByName(resourceId, ts.getTableName());
        if(dbTS!=null){
            dbTS.setTableLabelName(ts.getTableLabelName());
            dbTS.setTableComment(ts.getTableComment());
            dbTS.setTableType(ts.getTableType());
            dbTS.setMetadataJson(ts.getMetadataJson());
            this.updateObject(dbTS);
            return dbTS;
        } else {
            //检查是否有同名的表 TODO 待完善
            ts.setResourceId(resourceId);
            this.saveNewObject(ts);
            return ts;
        }
    }
}
