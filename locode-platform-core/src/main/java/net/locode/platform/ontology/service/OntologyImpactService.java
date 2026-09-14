package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.ontology.dao.OntologyDependencyDao;
import net.locode.platform.ontology.dao.OntologyDefineDao;
import net.locode.platform.ontology.po.OntologyDefine;
import net.locode.platform.ontology.po.OntologyDependency;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * 影响分析服务（ONT-M2-107）：基于依赖索引的正反查询。
 * 反向：来源工件变更影响哪些本体元素（ind_to）；正向：本体元素依赖哪些资源（ind_from）。
 */
@Service
public class OntologyImpactService {

    private static final Set<String> IMPLEMENTATION_TYPES = Set.of(
            "dde-api", "workflow", "function", "metaobject");
    private static final Set<String> PROJECTION_TYPES = Set.of("page", "api", "mcp-tool");

    @Autowired
    private OntologyDependencyDao dependencyDao;

    @Autowired
    private OntologyDefineDao ontologyDefineDao;
    @Autowired
    private OntologyAccess access;

    private OntologyDefine requirePublished(String id) {
        if (StringUtils.isBlank(id)) { throw OntologyAccess.denied(); }
        OntologyDefine define = ontologyDefineDao.getLatestPublished(id);
        access.requireDefinition(define);
        return define;
    }

    /**
     * 反向影响：来源工件（如 table:T_ORDER、dde-api:API_X、requirement:docId:secId）
     * 变更影响的本体元素列表
     */
    @Transactional(readOnly = true)
    public JSONArray impactOfSource(String ontologyId, String toType, String toId) {
        OntologyDefine scope = requirePublished(ontologyId);
        JSONArray result = new JSONArray();
        if (StringUtils.isBlank(toType) || StringUtils.isBlank(toId)) {
            return result;
        }
        List<OntologyDependency> rows = dependencyDao.listByTarget(ontologyId, scope.getVersion(), toType, toId);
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
        OntologyDefine scope = requirePublished(ontologyId);
        JSONArray result = new JSONArray();
        if (StringUtils.isBlank(fromType) || StringUtils.isBlank(fromId)) {
            return result;
        }
        List<OntologyDependency> rows = dependencyDao.listByFrom(ontologyId, scope.getVersion(), fromType, fromId);
        for (OntologyDependency row : rows) {
            if (StringUtils.isNotBlank(ontologyId)
                    && !StringUtils.equals(ontologyId, row.getOntologyId())) {
                continue;
            }
            result.add(toJson(row));
        }
        return result;
    }

    /**
     * 影响分析聚合：来源变更 → 本体元素 → 实现/投影工件 + 诊断与建议顺序。
     */
    @Transactional(readOnly = true)
    public JSONObject analyzeSource(String ontologyId, String toType, String toId) {
        OntologyDefine scope = requirePublished(ontologyId);
        JSONObject result = new JSONObject();
        result.put("query", new JSONObject().fluentPut("direction", "source-change")
                .fluentPut("toType", toType).fluentPut("toId", toId));
        if (StringUtils.isBlank(toType) || StringUtils.isBlank(toId)) {
            return emptyAnalysis(result);
        }
        List<OntologyDependency> impacts = dependencyDao.listByTarget(ontologyId, scope.getVersion(), toType, toId);
        JSONArray downstream = collectDownstream(impacts);
        return buildAnalysis(result, impacts, downstream);
    }

    /**
     * 本体元素变更分析：返回其直接依赖和反向引用，以及建议的发布顺序。
     */
    @Transactional(readOnly = true)
    public JSONObject analyzeElement(String ontologyId, String fromType, String fromId) {
        OntologyDefine scope = requirePublished(ontologyId);
        JSONObject result = new JSONObject();
        result.put("query", new JSONObject().fluentPut("direction", "element-change")
                .fluentPut("ontologyId", ontologyId)
                .fluentPut("fromType", fromType).fluentPut("fromId", fromId));
        if (StringUtils.isBlank(fromType) || StringUtils.isBlank(fromId)) {
            return emptyAnalysis(result);
        }
        List<OntologyDependency> dependencies = dependencyDao.listByFrom(ontologyId, scope.getVersion(), fromType, fromId);
        List<OntologyDependency> impacts = dependencyDao.listByTarget(ontologyId, scope.getVersion(), fromType, fromId);
        JSONArray referenced = new JSONArray();
        for (OntologyDependency row : dependencies) {
            if (StringUtils.isBlank(ontologyId)
                    || StringUtils.equals(ontologyId, row.getOntologyId())) {
                referenced.add(toJson(row));
            }
        }
        JSONArray downstream = collectDownstream(impacts);
        JSONObject analysis = buildAnalysis(result, impacts, downstream);
        analysis.put("dependencies", referenced);
        if ("action".equals(fromType) && StringUtils.isNotBlank(ontologyId)) {
            JSONObject action = findAction(ontologyId, fromId);
            if (action != null) {
                analysis.put("effects", actionEffects(action));
                analysis.put("externalSystems", externalSystems(referenced));
            }
        }
        return analysis;
    }

    private JSONObject findAction(String ontologyId, String actionId) {
        OntologyDefine define = ontologyDefineDao.getLatestPublished(ontologyId);
        if (define == null || StringUtils.isBlank(define.getDefinitionJson())) {
            return null;
        }
        JSONArray actions = JSONObject.parseObject(define.getDefinitionJson()).getJSONArray("actions");
        if (actions == null) {
            return null;
        }
        for (int i = 0; i < actions.size(); i++) {
            JSONObject action = actions.getJSONObject(i);
            if (StringUtils.equals(actionId, action.getString("id"))) {
                return action;
            }
        }
        return null;
    }

    private JSONArray actionEffects(JSONObject action) {
        JSONArray result = new JSONArray();
        JSONArray effects = action.getJSONArray("effects");
        if (effects == null) {
            return result;
        }
        String targetObject = action.getString("target");
        for (int i = 0; i < effects.size(); i++) {
            JSONObject effect = effects.getJSONObject(i).clone();
            if ("property".equals(effect.getString("kind"))
                    && !StringUtils.contains(effect.getString("property"), ".")) {
                effect.put("object", targetObject);
            } else if ("state".equals(effect.getString("kind"))) {
                effect.put("object", targetObject);
            }
            result.add(effect);
        }
        return result;
    }

    private JSONArray externalSystems(JSONArray dependencies) {
        JSONArray result = new JSONArray();
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < dependencies.size(); i++) {
            JSONObject dependency = dependencies.getJSONObject(i);
            String type = dependency.getString("toType");
            if (IMPLEMENTATION_TYPES.contains(type)) {
                String key = type + ":" + dependency.getString("toId");
                if (seen.add(key)) {
                    result.add(new JSONObject().fluentPut("type", type)
                            .fluentPut("id", dependency.getString("toId")));
                }
            }
        }
        return result;
    }

    private JSONArray collectDownstream(List<OntologyDependency> impacts) {
        JSONArray result = new JSONArray();
        Set<String> seenArtifacts = new HashSet<>();
        Set<String> visitedElements = new HashSet<>();
        if (impacts == null) {
            return result;
        }
        Deque<OntologyDependency> queue = new ArrayDeque<>();
        for (OntologyDependency impact : impacts) {
            queue.add(impact);
            if ("property".equals(impact.getFromType())
                    && StringUtils.contains(impact.getFromId(), ".")) {
                queue.add(copyElement(impact, "object",
                        StringUtils.substringBefore(impact.getFromId(), ".")));
            }
        }
        while (!queue.isEmpty()) {
            OntologyDependency impact = queue.removeFirst();
            String elementKey = impact.getOntologyId() + ":" + impact.getVersion() + ":"
                    + impact.getFromType() + ":" + impact.getFromId();
            if (!visitedElements.add(elementKey)) {
                continue;
            }
            List<OntologyDependency> rows = dependencyDao.listByFrom(
                    impact.getOntologyId(), impact.getVersion(), impact.getFromType(), impact.getFromId());
            collectTargets(rows, impact, result, seenArtifacts, visitedElements, queue);
            List<OntologyDependency> consumers = dependencyDao.listByTarget(
                    impact.getOntologyId(), impact.getVersion(), impact.getFromType(), impact.getFromId());
            collectConsumers(consumers, impact, visitedElements, queue);
            if ("object".equals(impact.getFromType())) {
                collectTargets(dependencyDao.listByFrom(impact.getOntologyId(), impact.getVersion(), "projection", impact.getFromId()),
                        impact, result, seenArtifacts, visitedElements, queue);
            }
        }
        return result;
    }

    private void collectTargets(List<OntologyDependency> rows, OntologyDependency context,
                                JSONArray result, Set<String> seenArtifacts,
                                Set<String> visitedElements,
                                Deque<OntologyDependency> queue) {
        for (OntologyDependency row : rows) {
            if (!StringUtils.equals(row.getOntologyId(), context.getOntologyId())
                    || !java.util.Objects.equals(row.getVersion(), context.getVersion())) {
                continue;
            }
            if (IMPLEMENTATION_TYPES.contains(row.getToType())
                    || PROJECTION_TYPES.contains(row.getToType())
                    || "policy".equals(row.getToType())) {
                String key = row.getOntologyId() + ":" + row.getVersion() + ":"
                        + row.getToType() + ":" + row.getToId();
                if (seenArtifacts.add(key)) {
                    result.add(toJson(row));
                }
                continue;
            }
            String elementKey = row.getOntologyId() + ":" + row.getVersion() + ":"
                    + row.getToType() + ":" + row.getToId();
            if (!visitedElements.contains(elementKey)) {
                queue.add(copyElement(row, row.getToType(), row.getToId()));
            }
        }
    }

    private void collectConsumers(List<OntologyDependency> rows, OntologyDependency context,
                                  Set<String> visitedElements,
                                  Deque<OntologyDependency> queue) {
        for (OntologyDependency row : rows) {
            if (!StringUtils.equals(row.getOntologyId(), context.getOntologyId())
                    || !java.util.Objects.equals(row.getVersion(), context.getVersion())) {
                continue;
            }
            String elementKey = row.getOntologyId() + ":" + row.getVersion() + ":"
                    + row.getFromType() + ":" + row.getFromId();
            if (!visitedElements.contains(elementKey)) {
                queue.add(copyElement(row, row.getFromType(), row.getFromId()));
            }
        }
    }

    private OntologyDependency copyElement(OntologyDependency source, String fromType, String fromId) {
        OntologyDependency copy = new OntologyDependency();
        copy.setOntologyId(source.getOntologyId());
        copy.setVersion(source.getVersion());
        copy.setFromType(fromType);
        copy.setFromId(fromId);
        return copy;
    }

    private JSONObject buildAnalysis(JSONObject result, List<OntologyDependency> impacts,
                                     JSONArray downstream) {
        JSONArray impactRows = new JSONArray();
        JSONArray blocking = new JSONArray();
        JSONArray warnings = new JSONArray();
        for (OntologyDependency row : impacts) {
            JSONObject item = toJson(row);
            impactRows.add(item);
            if ("broken".equals(row.getVerificationState())) {
                blocking.add(item);
            } else if ("stale".equals(row.getVerificationState())) {
                warnings.add(item);
            }
        }
        result.put("impactCount", impactRows.size());
        result.put("impacts", impactRows);
        result.put("downstream", downstream);
        result.put("blocking", blocking);
        result.put("warnings", warnings);
        result.put("suggestedPublishOrder", suggestedOrder(impactRows, downstream));
        return result;
    }

    private JSONArray suggestedOrder(JSONArray impacts, JSONArray downstream) {
        JSONArray order = new JSONArray();
        if (!impacts.isEmpty()) {
            order.add(new JSONObject().fluentPut("order", 1).fluentPut("stage", "ontology")
                    .fluentPut("description", "复核并重新发布受影响的本体元素"));
        }
        JSONArray implementations = new JSONArray();
        JSONArray projections = new JSONArray();
        JSONArray policies = new JSONArray();
        for (int i = 0; i < downstream.size(); i++) {
            JSONObject item = downstream.getJSONObject(i);
            switch (StringUtils.defaultString(item.getString("toType"))) {
                case "dde-api", "workflow", "function", "metaobject" -> implementations.add(item);
                case "page", "api", "mcp-tool" -> projections.add(item);
                case "policy" -> policies.add(item);
                default -> {
                    // 不在建议顺序中展开
                }
            }
        }
        int orderNo = 2;
        if (!policies.isEmpty()) {
            order.add(new JSONObject().fluentPut("order", orderNo++).fluentPut("stage", "policy")
                    .fluentPut("description", "先确认权限策略，再放行实现与投影").fluentPut("items", policies));
        }
        if (!implementations.isEmpty()) {
            order.add(new JSONObject().fluentPut("order", orderNo++).fluentPut("stage", "implementation")
                    .fluentPut("description", "同步 DDE API、流程或 Function 实现").fluentPut("items", implementations));
        }
        if (!projections.isEmpty()) {
            order.add(new JSONObject().fluentPut("order", orderNo).fluentPut("stage", "projection")
                    .fluentPut("description", "最后同步页面、API 或 MCP 投影").fluentPut("items", projections));
        }
        return order;
    }

    private JSONObject emptyAnalysis(JSONObject result) {
        result.put("impactCount", 0);
        result.put("impacts", new JSONArray());
        result.put("downstream", new JSONArray());
        result.put("blocking", new JSONArray());
        result.put("warnings", new JSONArray());
        result.put("suggestedPublishOrder", new JSONArray());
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
