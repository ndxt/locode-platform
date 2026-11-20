package net.locode.platform.system.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.system.po.LlmServiceConfig;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository("llmServiceConfigDao")
public class LlmServiceConfigDao extends BaseDaoImpl<LlmServiceConfig, JSONObject> {
    // MySQL Connector/J may expose TINYINT(1) as Boolean, while the entity uses Integer.
    private static final String SELECT_CONFIG = "select TOP_UNIT, PROVIDER, BASE_URL, API_FORMAT, API_KEY_CIPHER, "
            + "DEFAULT_MODEL, MODELS_JSON, CASE WHEN IS_DEFAULT = 1 THEN 1 ELSE 0 END AS IS_DEFAULT, "
            + "LAST_UPDATOR, LAST_UPDATE_TIME from F_LLM_SERVICE_CONFIG";

    public void lockTenant(String topUnit) {
        DatabaseOptUtils.getScalarObjectQuery(this,
                "select TOP_UNIT from F_TENANT_INFO where TOP_UNIT = ? for update", new Object[]{topUnit});
    }

    public LlmServiceConfig findByTopUnitAndProvider(String topUnit, String provider) {
        List<LlmServiceConfig> found = super.listObjectsBySql(
                SELECT_CONFIG + " where TOP_UNIT = ? and PROVIDER = ?",
                new Object[]{topUnit, provider});
        if (found == null || found.isEmpty()) {
            return null;
        }
        return found.get(0);
    }

    public List<LlmServiceConfig> listByTopUnit(String topUnit) {
        List<LlmServiceConfig> found = super.listObjectsBySql(
                SELECT_CONFIG + " where TOP_UNIT = ? order by PROVIDER",
                new Object[]{topUnit});
        if (found == null) {
            return List.of();
        }
        return found;
    }

    /** 同租户至多一条默认。若历史数据有多条，取供应商标识最小的一条。 */
    public LlmServiceConfig findDefault(String topUnit) {
        List<LlmServiceConfig> found = super.listObjectsBySql(
                SELECT_CONFIG + " where TOP_UNIT = ? and IS_DEFAULT = 1 order by PROVIDER",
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
        DatabaseOptUtils.doExecuteSql(this,
                "update F_LLM_SERVICE_CONFIG set IS_DEFAULT = 0 where TOP_UNIT = ? and IS_DEFAULT = 1",
                new Object[]{topUnit});
    }
}
