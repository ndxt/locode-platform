package net.locode.platform.page.dao;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.database.jsonmaptable.GeneralJsonObjectDao;
import com.centit.support.database.metadata.TableField;
import com.centit.support.database.orm.JpaMetadata;
import net.locode.platform.page.po.PageDraft;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.tuple.Pair;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository("pageDraftDao")
public class PageDraftDao extends BaseDaoImpl<PageDraft, String> {

    public List<PageDraft> listPageWithDefByApplicationId(String applicationId) {
        Pair<String, TableField[]> querySql =  GeneralJsonObjectDao.buildSelectSqlWithFields(
                JpaMetadata.fetchTableMapInfo(PageDraft.class),
                null, false, "APPLICATION_ID = ? and is_deleted = 'F' ", false, null);
        return this.listObjectsBySql(querySql.getLeft(), new Object[] {applicationId});
    }

    public List<PageDraft> listPageWithDefByModuleId(String moduleId) {
        Pair<String, TableField[]> querySql =  GeneralJsonObjectDao.buildSelectSqlWithFields(
                JpaMetadata.fetchTableMapInfo(PageDraft.class),
                null, false, "MODULE_ID = ? and is_deleted = 'F' ", false, null);
        return this.listObjectsBySql(querySql.getLeft(), new Object[] {moduleId});
    }

    public List<PageDraft> listPagesByModuleId(String moduleId) {
        return this.listObjectsByProperties(CollectionsOpt.createHashMap(
                "moduleId", moduleId, "deleted", false));
    }

    public void updateSourceId(String applicationId) {
        DatabaseOptUtils.doExecuteSql(this,
                "update f_page_draft set SOURCE_ID = page_id where APPLICATION_ID = ? and SOURCE_ID is null",
                new Object[]{applicationId});
    }

    public void updateSourceIdByModule(String moduleId) {
        DatabaseOptUtils.doExecuteSql(this,
                "update f_page_draft set SOURCE_ID = page_id where module_ID = ? and SOURCE_ID is null",
                new Object[]{moduleId});
    }

    public String findSimilarPage(String applicationId, String moduleId, String sourceId, String pageName) {
        String pageId = StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select page_id from f_page_draft where APPLICATION_ID = ? and SOURCE_ID = ?",
                new Object[]{applicationId, sourceId}));
        if(StringUtils.isNotBlank(pageId)){
            return pageId;
        }
        return StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select page_id from f_page_draft where APPLICATION_ID = ? " +
                        " and module_ID = ? and SOURCE_ID is null and page_Name = ?",
                new Object[]{applicationId, moduleId, pageName}));
    }

    public String findApplicationId(String pageId) {
        return StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select APPLICATION_ID from f_page_draft where page_id = ?",
                new Object[]{pageId}));
    }

    public void moveToRecycleBin(String pageId){
        DatabaseOptUtils.doExecuteSql(this,
                "update f_page_draft set IS_DELETED = 'T', publish_time = ?  where page_id = ?",
                new Object[]{DatetimeOpt.currentUtilDate(), pageId});
    }

    public void recoverFromRecycleBin(String pageId){
        DatabaseOptUtils.doExecuteSql(this,
                "update f_page_draft set IS_DELETED = 'F', publish_time = ?  where page_id = ?",
                new Object[]{DatetimeOpt.currentUtilDate(), pageId});
    }

    public JSONObject getPcPageDefJson(String pageId){
        JSONObject jsonObject = DatabaseOptUtils.getObjectBySqlAsJson(this,
                "select PAGE_DEFINITION, DATA_STRUCTURE from f_page_draft where page_id = ?",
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
                "select PAGE_DEFINITION, APP_PAGE_DEFINITION, DATA_STRUCTURE from f_page_draft where page_id = ?",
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
