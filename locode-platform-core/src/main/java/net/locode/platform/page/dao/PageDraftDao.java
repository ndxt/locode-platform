package net.locode.platform.page.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.StringBaseOpt;
import net.locode.platform.page.po.PageDraft;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository("pageDraftDao")
public class PageDraftDao extends BaseDaoImpl<PageDraft, String> {

    public List<PageDraft> listPagesByApplicationId(String applicationId) {
        return this.listObjectsByProperties(CollectionsOpt.createHashMap("applicationId", applicationId));
    }

    public List<PageDraft> listPagesByModuleId(String moduleId) {
        return this.listObjectsByProperties(CollectionsOpt.createHashMap("moduleId", moduleId));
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
}
