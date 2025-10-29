package net.locode.platform.application.dao;

import com.centit.framework.core.dao.CodeBook;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.application.po.ApplicationInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Repository("applicationInfoDao")
public class ApplicationInfoDao extends BaseDaoImpl<ApplicationInfo, String> {

    public Map<String, String> getFilterField() {
        Map<String, String> filterField = new HashMap<>();
        filterField.put("appId", CodeBook.LIKE_HQL_ID);
        filterField.put("appName", CodeBook.LIKE_HQL_ID);
        filterField.put("appType", CodeBook.LIKE_HQL_ID);
        filterField.put("topUnit", CodeBook.LIKE_HQL_ID);
        filterField.put("hasInterface", CodeBook.LIKE_HQL_ID);
        filterField.put("interfaceUrl", CodeBook.LIKE_HQL_ID);
        filterField.put("created", CodeBook.LIKE_HQL_ID);
        filterField.put("lastUpdateTime", CodeBook.LIKE_HQL_ID);
        filterField.put("createTime", CodeBook.LIKE_HQL_ID);
        return filterField;
    }

    @Transactional
    public List<ApplicationInfo> listApplicationInfoByUnit(String topUnit){
        return super.listObjectsByFilter(
            " where IS_DELETE = 'F' AND TOP_UNIT = ?",
            new Object[]{topUnit});
    }

    @Transactional
    public ApplicationInfo getApplicationInfoByRelOpt(String relModuleId){
        if(StringUtils.isBlank(relModuleId)) return null;
        return super.getObjectByProperties(CollectionsOpt.createHashMap("relModuleId", relModuleId));
    }

    public int countApplicationInfoByTopUnit(String topUnit) {
        if(StringUtils.isBlank(topUnit)) return 0;
        return this.countObjectByProperties(CollectionsOpt.createHashMap("topUnit", topUnit));
    }
}
