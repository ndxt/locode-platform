package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.ontology.dao.OntologyDependencyDao;
import net.locode.platform.ontology.po.OntologyDependency;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * 影响分析服务（ONT-M2-107）：基于依赖索引的正反查询。
 * 反向：来源工件变更影响哪些本体元素（ind_to）；正向：本体元素依赖哪些资源（ind_from）。
 */
@Service
public class OntologyImpactService {

    @Autowired
    private OntologyDependencyDao dependencyDao;

    /**
     * 反向影响：来源工件（如 table:T_ORDER、dde-api:API_X、requirement:docId:secId）
     * 变更影响的本体元素列表
     */
    @Transactional(readOnly = true)
    public JSONArray impactOfSource(String toType, String toId) {
        JSONArray result = new JSONArray();
        if (StringUtils.isBlank(toType) || StringUtils.isBlank(toId)) {
            return result;
        }
        List<OntologyDependency> rows = dependencyDao.listByTarget(toType, toId);
        for (OntologyDependency row : rows) {
            result.add(toJson(row));
        }
        return result;
    }

    /**
     * 正向依赖：本体元素（如 action:order.submit）依赖的全部资源
     */
    @Transactional(readOnly = true)
    public JSONArray dependenciesOfElement(String ontologyId, String fromType, String fromId) {
        JSONArray result = new JSONArray();
        if (StringUtils.isBlank(fromType) || StringUtils.isBlank(fromId)) {
            return result;
        }
        List<OntologyDependency> rows = dependencyDao.listByFrom(fromType, fromId);
        for (OntologyDependency row : rows) {
            if (StringUtils.isNotBlank(ontologyId)
                    && !StringUtils.equals(ontologyId, row.getOntologyId())) {
                continue;
            }
            result.add(toJson(row));
        }
        return result;
    }

    private JSONObject toJson(OntologyDependency row) {
        return new JSONObject()
                .fluentPut("ontologyId", row.getOntologyId())
                .fluentPut("version", row.getVersion())
                .fluentPut("fromType", row.getFromType())
                .fluentPut("fromId", row.getFromId())
                .fluentPut("toType", row.getToType())
                .fluentPut("toId", row.getToId())
                .fluentPut("dependencyKind", row.getDependencyKind())
                .fluentPut("requiredVersion", row.getRequiredVersion())
                .fluentPut("verificationState", row.getVerificationState());
    }
}
