package net.locode.platform.system.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.system.po.LlmServiceConfig;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository("llmServiceConfigDao")
public class LlmServiceConfigDao extends BaseDaoImpl<LlmServiceConfig, String> {

    public LlmServiceConfig findByScopeAndOwner(String configScope, String topUnit) {
        List<LlmServiceConfig> found = super.listObjectsByFilter(
                " where CONFIG_SCOPE = ? and TOP_UNIT = ?",
                new Object[]{configScope, topUnit});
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

    public void deleteConfig(String configId) {
        super.deleteObjectById(configId);
    }
}
