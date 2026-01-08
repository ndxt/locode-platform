package net.locode.platform.page.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.page.po.PageDefine;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository("pageDefineDao")
public class PageDefineDao extends BaseDaoImpl<PageDefine, String> {

    public List<PageDefine> listPagesByApplicationId(String applicationId) {
        return this.listObjectsByProperties(CollectionsOpt.createHashMap("applicationId", applicationId));
    }

    public List<PageDefine> listPagesByModuleId(String moduleId) {
        return this.listObjectsByProperties(CollectionsOpt.createHashMap("moduleId", moduleId));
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

}

