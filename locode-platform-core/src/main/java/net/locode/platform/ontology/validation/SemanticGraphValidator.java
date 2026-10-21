package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.framework.common.I18nSupport;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Component;

import java.util.*;

/** Stable semantic identities and explicit analysis facts; no implementation-completeness gates. */
@Component
public class SemanticGraphValidator {

    public static final String CODE_DUPLICATE = "ONT-SEM-001";
    public static final String CODE_NAME_OVERLAP = "ONT-SEM-108";

    public List<OntologyDiagnostic> validate(JSONObject definition) {
        List<OntologyDiagnostic> diagnostics = new ArrayList<>();
        if (definition == null) {
            return diagnostics;
        }
        checkDuplicateIds(definition, diagnostics);
        return diagnostics;
    }

    /**
     * 重复定义：同一数组内 id 重复；对象显示名/别名跨对象命中（同一中文名或别名重叠）
     */
    private void checkDuplicateIds(JSONObject definition, List<OntologyDiagnostic> diagnostics) {
        for (String field : new String[]{
                "groups", "objects", "valueTypes", "links", "functions", "lifecycles", "actions", "policies"}) {
            JSONArray array = definition.getJSONArray(field);
            if (array == null) {
                continue;
            }
            checkCollectionIds(array, field, diagnostics);
        }
        JSONArray objects = definition.getJSONArray("objects");
        if (objects != null) {
            for (int i = 0; i < objects.size(); i++) {
                checkCollectionIds(objects.getJSONObject(i).getJSONArray("properties"),
                        "objects[" + i + "].properties", diagnostics);
            }
        }
        JSONArray lifecycles = definition.getJSONArray("lifecycles");
        if (lifecycles != null) {
            for (int i = 0; i < lifecycles.size(); i++) {
                checkCollectionIds(lifecycles.getJSONObject(i).getJSONArray("transitions"),
                        "lifecycles[" + i + "].transitions", diagnostics);
            }
        }

        // 同义词命中：两个对象的显示名相同或别名互相包含对方的显示名
        if (objects == null) {
            return;
        }
        Map<String, String> nameToObjectId = new HashMap<>();
        for (int i = 0; i < objects.size(); i++) {
            JSONObject object = objects.getJSONObject(i);
            String objectId = object.getString("id");
            if (StringUtils.isBlank(objectId)) { continue; }
            Set<String> names = new HashSet<>();
            if (StringUtils.isNotBlank(object.getString("displayName"))) {
                names.add(object.getString("displayName"));
            }
            JSONArray aliases = object.getJSONArray("aliases");
            if (aliases != null) {
                for (int j = 0; j < aliases.size(); j++) {
                    if (StringUtils.isNotBlank(aliases.getString(j))) {
                        names.add(aliases.getString(j));
                    }
                }
            }
            for (String name : names) {
                String existing = nameToObjectId.putIfAbsent(name, objectId);
                if (existing != null && !existing.equals(objectId)) {
                    diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_WARNING,
                            CODE_NAME_OVERLAP, "objects." + objectId,
                            I18nSupport.getMessage("warning.ontology.name_overlap", objectId, existing, name),
                            "SemanticGraphValidator"));
                }
            }
        }
    }

    private void checkCollectionIds(JSONArray array, String path, List<OntologyDiagnostic> diagnostics) {
        if (array == null) { return; }
        Map<String, Integer> seen = new HashMap<>();
        for (int i = 0; i < array.size(); i++) {
            String id = array.getJSONObject(i).getString("id");
            if (StringUtils.isBlank(id)) { continue; }
            Integer first = seen.putIfAbsent(id, i);
            if (first != null) {
                diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                        CODE_DUPLICATE, path + "[" + i + "].id",
                        I18nSupport.getMessage("error.ontology.duplicate_id", path, id, first),
                        "SemanticGraphValidator"));
            }
        }
    }

}
