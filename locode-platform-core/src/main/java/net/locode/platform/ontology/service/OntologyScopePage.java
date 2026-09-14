package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.ontology.po.OntologyDefine;

import java.util.Comparator;
import java.util.List;

/** Pages an already authorized scope; never use this helper instead of module/definition access checks. */
public final class OntologyScopePage {
    private OntologyScopePage() { }

    public static JSONObject build(String applicationId, String moduleId, List<OntologyDefine> authorized,
                                   Integer requestedOffset, Integer requestedLimit) {
        int offset = requestedOffset == null ? 0 : requestedOffset;
        int limit = requestedLimit == null ? 50 : requestedLimit;
        if (offset < 0 || limit < 1 || limit > 200) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "offset 必须非负，limit 必须在 1～200 之间");
        }
        List<OntologyDefine> sorted = authorized.stream()
                .sorted(Comparator.comparing(OntologyDefine::getOntologyId)).toList();
        int start = Math.min(offset, sorted.size());
        int end = start + Math.min(limit, sorted.size() - start);
        JSONArray items = new JSONArray();
        for (OntologyDefine define : sorted.subList(start, end)) {
            JSONObject definition = JSONObject.parseObject(define.getDefinitionJson());
            items.add(JSONObject.of("ontologyId", define.getOntologyId(),
                    "semanticId", definition.getString("ontologyId"), "displayName", definition.getString("displayName"),
                    "version", define.getVersion(), "sourceVersion", JSONObject.of("dependencyHash", define.getDependencyHash()),
                    "publishedAt", define.getPublishTime()));
        }
        boolean hasMore = end < sorted.size();
        return JSONObject.of("applicationId", applicationId, "moduleId", moduleId, "ontologies", items,
                "total", sorted.size(), "offset", offset, "limit", limit, "returned", items.size(),
                "hasMore", hasMore, "nextOffset", hasMore ? end : null);
    }
}
