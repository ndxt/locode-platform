package net.locode.platform.page.dao;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.database.jsonmaptable.GeneralJsonObjectDao;
import com.centit.support.database.metadata.TableField;
import com.centit.support.database.orm.JpaMetadata;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.page.po.PageDefine;
import net.locode.platform.framework.dao.JsonTextJdbcWriter;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.tuple.Pair;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;

@Repository("pageDefineDao")
public class PageDefineDao extends BaseDaoImpl<PageDefine, String> {

    private static final List<String> JSON_FIELDS = List.of("pageDefinition", "appPageDefinition", "dataStructure");

    @Override
    public void saveNewObject(PageDefine page) {
        jdbcTemplate.execute((ConnectionCallback<Void>) connection -> {
            JsonTextJdbcWriter.insert(connection, page, JSON_FIELDS);
            return null;
        });
    }

    @Override
    public int updateObject(PageDefine page) {
        return updateObject((Collection<String>) null, page);
    }

    @Override
    public int updateObject(Collection<String> fields, PageDefine page) {
        Integer changed = jdbcTemplate.execute((ConnectionCallback<Integer>) connection ->
                JsonTextJdbcWriter.update(connection, fields, page, JSON_FIELDS));
        return changed == null ? 0 : changed;
    }

    /** Formal definitions only. Bound the database read before decoding page JSON. */
    public JSONArray listRuntimeEntries(String applicationId, String keyword, PageDesc page) {
        String where = " FROM f_page_define WHERE APPLICATION_ID = ? AND IS_DELETED = 'F'";
        java.util.ArrayList<Object> args = new java.util.ArrayList<>();
        args.add(applicationId);
        if (StringUtils.isNotBlank(keyword)) {
            // JSON is only a coarse search index here; the manager checks projected metadata.
            where += " AND (LOWER(PAGE_NAME) LIKE ? ESCAPE '!' OR LOWER(MODEL_COMMENT) LIKE ? ESCAPE '!'"
                + " OR LOWER(PAGE_DEFINITION) LIKE ? ESCAPE '!' OR LOWER(APP_PAGE_DEFINITION) LIKE ? ESCAPE '!')";
            String term = "%" + keyword.toLowerCase(java.util.Locale.ROOT)
                .replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%";
            for (int i = 0; i < 4; i++) args.add(term);
        }
        return DatabaseOptUtils.listObjectsBySqlAsJson(this, "SELECT *" + where + " ORDER BY PAGE_ID",
            "SELECT COUNT(*)" + where, args.toArray(), page);
    }

    public JSONObject getRuntimeEntry(String applicationId, String pageId) {
        return DatabaseOptUtils.getObjectBySqlAsJson(this,
            "SELECT * FROM f_page_define WHERE APPLICATION_ID = ? AND PAGE_ID = ? AND IS_DELETED = 'F'",
            new Object[]{applicationId, pageId});
    }

    public List<PageDefine> listPageWithDefByApplicationId(String applicationId) {
        Pair<String, TableField[]> querySql =  GeneralJsonObjectDao.buildSelectSqlWithFields(
                JpaMetadata.fetchTableMapInfo(PageDefine.class),
                null, false, "APPLICATION_ID = ? and is_deleted = 'F' ", false, null);
        return this.listObjectsBySql(querySql.getLeft(), new Object[] {applicationId});
    }

    public List<PageDefine> listPageWithDefByModuleId(String moduleId) {
        Pair<String, TableField[]> querySql =  GeneralJsonObjectDao.buildSelectSqlWithFields(
                JpaMetadata.fetchTableMapInfo(PageDefine.class),
                null, false, "MODULE_ID = ? and is_deleted = 'F' ", false, null);
        return this.listObjectsBySql(querySql.getLeft(), new Object[] {moduleId});
    }

    public List<PageDefine> listPagesByModuleId(String moduleId) {
        return this.listObjectsByProperties(CollectionsOpt.createHashMap(
                "moduleId", moduleId, "deleted", false));
    }

    public void updateSourceId(String applicationId) {
        DatabaseOptUtils.doExecuteSql(this,
                "update f_page_define set SOURCE_ID = page_id where APPLICATION_ID = ? and SOURCE_ID is null",
                new Object[]{applicationId});
    }

    public void updateSourceIdByModule(String moduleId) {
        DatabaseOptUtils.doExecuteSql(this,
                "update f_page_define set SOURCE_ID = page_id where module_ID = ? and SOURCE_ID is null",
                new Object[]{moduleId});
    }

    public void moveToRecycleBin(String pageId){
        DatabaseOptUtils.doExecuteSql(this,
                "update f_page_define set IS_DELETED = 'T', publish_time = ?  where page_id = ?",
                new Object[]{DatetimeOpt.currentUtilDate(), pageId});
    }

    public void recoverFromRecycleBin(String pageId){
        DatabaseOptUtils.doExecuteSql(this,
                "update f_page_define set IS_DELETED = 'F', publish_time = ?  where page_id = ?",
                new Object[]{DatetimeOpt.currentUtilDate(), pageId});
    }

    public JSONObject getPcPageDefJson(String pageId){
        JSONObject jsonObject = DatabaseOptUtils.getObjectBySqlAsJson(this,
                "select PAGE_DEFINITION, DATA_STRUCTURE from f_page_define where page_id = ? and IS_DELETED = 'F'",
                new Object[]{pageId});
        if(jsonObject == null){
            return null;
        }
        JSONObject page = new JSONObject();
        page.put("page", JSON.parse(jsonObject.getString("pageDefinition")));
        page.put("structure", JSON.parse(jsonObject.getString("dataStructure")));
        return page;
    }

    public JSONObject getAppPageDefJson(String pageId){
        JSONObject jsonObject =  DatabaseOptUtils.getObjectBySqlAsJson(this,
                "select PAGE_DEFINITION, APP_PAGE_DEFINITION, DATA_STRUCTURE from f_page_define where page_id = ? and IS_DELETED = 'F'",
                new Object[]{pageId});
        if(jsonObject == null){
            return null;
        }
        String pageJson = jsonObject.getString("appPageDefinition");
        if(StringUtils.isBlank(pageJson)){
            pageJson = jsonObject.getString("pageDefinition");
        }
        JSONObject page = new JSONObject();
        page.put("page", JSON.parse(pageJson));
        page.put("structure", JSON.parse(jsonObject.getString("dataStructure")));
        return page;
    }
}
