package net.locode.platform.system.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.system.po.LlmServiceConfig;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository("llmServiceConfigDao")
public class LlmServiceConfigDao extends BaseDaoImpl<LlmServiceConfig, JSONObject> {

    public LlmServiceConfig findByTopUnitAndProvider(String topUnit, String provider) {
        List<LlmServiceConfig> found = super.listObjectsByFilter(
                " where TOP_UNIT = ? and PROVIDER = ?",
                new Object[]{topUnit, provider});
        if (found == null || found.isEmpty()) {
            return null;
        }
        return found.get(0);
    }

    public List<LlmServiceConfig> listByTopUnit(String topUnit) {
        List<LlmServiceConfig> found = super.listObjectsByFilter(
                " where TOP_UNIT = ? order by PROVIDER",
                new Object[]{topUnit});
        if (found == null) {
            return List.of();
        }
        return found;
    }

    /** 同租户至多一条默认。若历史数据有多条，取供应商标识最小的一条。 */
    public LlmServiceConfig findDefault(String topUnit) {
        List<LlmServiceConfig> found = super.listObjectsByFilter(
                " where TOP_UNIT = ? and IS_DEFAULT = 1 order by PROVIDER",
                new Object[]{topUnit});
        if (found == null || found.isEmpty()) {
            return null;
        }
        return found.get(0);
    }

    public void insertConfig(LlmServiceConfig config) {
        super.saveNewObject(config);
    }

    public void updateConfig(LlmServiceConfig config) {
        super.updateObject(config);
    }

    public void deleteConfig(String topUnit, String provider) {
        super.deleteObjectsByProperties(CollectionsOpt.createHashMap(
                "topUnit", topUnit, "provider", provider));
    }

    public void clearDefault(String topUnit) {
        List<LlmServiceConfig> rows = listByTopUnit(topUnit);
        for (LlmServiceConfig row : rows) {
            if (row.getIsDefault() != null && row.getIsDefault() == LlmServiceConfig.DEFAULT_ROW) {
                row.setIsDefault(LlmServiceConfig.NOT_DEFAULT_ROW);
                super.updateObject(row);
            }
        }
    }
}
