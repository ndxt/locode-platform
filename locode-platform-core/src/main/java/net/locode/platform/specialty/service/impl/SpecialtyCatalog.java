package net.locode.platform.specialty.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.framework.common.ResponseData;

import java.util.*;

final class SpecialtyCatalog {
    private SpecialtyCatalog() {}

    static String tagKey(JSONObject tag) {
        return JSON.toJSONString(JSONArray.of(tag.getString("dimension"), tag.getString("tagId")));
    }

    static Map<String, JSONObject> vocabulary(JSONObject state) {
        Map<String, JSONObject> result = new LinkedHashMap<>();
        for (JSONObject tag : state.getJSONArray("catalogVocabulary").toList(JSONObject.class)) result.put(tagKey(tag), tag);
        return result;
    }

    static JSONArray definitions(JSONArray proposed, JSONObject entry, Map<String, JSONObject> published) {
        Map<String, JSONObject> definitions = new HashMap<>(published);
        Set<String> edited = new HashSet<>();
        JSONObject tags = entry.getJSONObject("tags");
        for (Object item : proposed) {
            JSONObject tag = SpecialtyContent.object(item, "tagDefinitions");
            SpecialtyContent.fields(tag, "dimension tagId label aliases", "");
            String dim = SpecialtyContent.text(tag.get("dimension"), "dimension");
            SpecialtyContent.check(SpecialtyContent.DIMENSIONS.contains(dim) && tags.getJSONArray(dim).contains(tag.get("tagId")), "tagId");
            SpecialtyContent.text(tag.get("label"), "label");
            JSONObject normalized = tag.clone();
            normalized.put("aliases", new JSONArray(new TreeSet<>(SpecialtyContent.strings(tag.get("aliases"), "aliases", false))));
            String key = tagKey(tag);
            SpecialtyContent.check(edited.add(key), "tagDefinitions");
            definitions.put(key, normalized);
        }
        JSONArray result = new JSONArray();
        for (String dimension : SpecialtyContent.DIMENSIONS) {
            for (Object id : tags.getJSONArray(dimension)) {
                JSONObject fallback = JSONObject.of("dimension", dimension, "tagId", id, "label", id, "aliases", new JSONArray());
                result.add(definitions.getOrDefault(tagKey(fallback), fallback));
            }
        }
        return result;
    }

    static JSONObject published(JSONObject state, String ref) {
        int separator = ref.indexOf('@');
        JSONObject record = separator < 1 ? null : state.getJSONObject("records").getJSONObject(ref.substring(0, separator));
        if (record == null || !ref.equals(record.getString("ref"))) {
            throw SpecialtyContent.error(ResponseData.ERROR_NOT_FOUND, "entry_missing");
        }
        return record;
    }
}
