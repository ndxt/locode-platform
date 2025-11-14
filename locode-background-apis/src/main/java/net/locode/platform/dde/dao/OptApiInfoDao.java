package net.locode.platform.dde.dao;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import net.locode.platform.dde.po.OptApiInfo;
import org.springframework.stereotype.Repository;

import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Repository
public class OptApiInfoDao extends BaseDaoImpl<OptApiInfo, String> {

    public Map<String, Object> statApplicationInfo(String applicationId) {
        Map<String, Object> map = new HashMap<>(8);

        int apiCount = NumberBaseOpt.castObjectToInteger( DatabaseOptUtils.getScalarObjectQuery(this,
                "select count(*) as dataSum from F_OPT_API_INFO where APP_ID = ?", new Object[]{applicationId}), 0);
        int pageCount = NumberBaseOpt.castObjectToInteger( DatabaseOptUtils.getScalarObjectQuery(this,
                "select count(*) as dataSum from f_page_define where APP_ID = ?", new Object[]{applicationId}), 0);
        int flowCount = NumberBaseOpt.castObjectToInteger( DatabaseOptUtils.getScalarObjectQuery(this,
                "select count(distinct flow_code) as dataSum from f_flow_define where APP_ID = ?", new Object[]{applicationId}), 0);
        int moduleCount = NumberBaseOpt.castObjectToInteger( DatabaseOptUtils.getScalarObjectQuery(this,
                "select count(*) as dataSum from F_MODULE_INFO where APP_ID = ?", new Object[]{applicationId}), 0);
        map.put("apiCount", apiCount);
        map.put("pageCount", pageCount);
        map.put("flowCount", flowCount);
        map.put("moduleCount", moduleCount);
        return map;
    }

    public Map<String, String> mapOptApiName(List<String> apiIds) {
        if(apiIds == null || apiIds.isEmpty()) return Collections.emptyMap();
        JSONArray jsonArray = DatabaseOptUtils.listObjectsByNamedSqlAsJson(this,
                "select a.OPT_API_ID, a.OPT_NAME " +
                        "from F_OPT_API_INFO a " +
                        "where a.OPT_API_ID in (:ids) ", CollectionsOpt.createHashMap("ids", apiIds));
        if(jsonArray==null) return Collections.emptyMap();
        Map<String, String> map = new HashMap<>(jsonArray.size());
        for (Object obj : jsonArray){
            JSONObject jsonObject = (JSONObject) obj;
            map.put(jsonObject.getString("optApiId"), jsonObject.getString("optName"));
        }
        return map;
    }
}
