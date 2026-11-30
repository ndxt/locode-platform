package net.locode.platform.specialty.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;

import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.specialty.dto.SpecialtyActor;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/** Validates a single ordered release of already prepared candidates before reserving its Git write. */
final class SpecialtyBatchPublication {
    static final String ACTION = "release_publish_batch";

    private SpecialtyBatchPublication() {}

    static JSONArray members(JSONObject input) {
        SpecialtyContent.fields(input, "operationId items", "");
        JSONArray items = SpecialtyContent.array(input.get("items"), "items", true);
        Set<String> requested = new HashSet<>();
        for (int i = 0; i < items.size(); i++) {
            String id = null;
            try {
                JSONObject member = SpecialtyContent.object(items.get(i), "items");
                id = SpecialtyContent.token(member.get("candidateId"), "candidateId");
                SpecialtyContent.fields(member, "candidateId expectedRevision contentHash", "");
                SpecialtyContent.check(requested.add(id), "candidateId");
                Object revision = member.get("expectedRevision");
                SpecialtyContent.check((revision instanceof Integer || revision instanceof Long)
                        && ((Number) revision).longValue() > 0, "expectedRevision");
                SpecialtyContent.check(member.get("contentHash") instanceof String hash
                        && hash.matches("[0-9a-f]{64}"), "contentHash");
            } catch (ObjectException problem) {
                throw itemError(i, id, problem);
            }
        }
        return items;
    }

    static ObjectException itemError(int index, String candidateId, ObjectException cause) {
        JSONObject fields = JSONObject.of("itemNo", index + 1);
        if (candidateId != null) fields.put("candidateId", candidateId);
        String message = I18nSupport.getMessage("error.specialty.batch_item", index + 1, cause.getMessage());
        return new ObjectException(fields, cause.getExceptionCode(), message, cause);
    }

    static JSONObject prepare(JSONObject state, JSONArray items, SpecialtyActor actor, JSONArray changes) {
        JSONObject refs = new JSONObject();
        for (int i = 0; i < items.size(); i++) {
            String candidateId = items.getJSONObject(i).getString("candidateId");
            JSONObject entry = state.getJSONObject("candidates").getJSONObject(candidateId).getJSONObject("entry");
            if (refs.putIfAbsent(entry.getString("entryId"), SpecialtyContent.ref(entry)) != null)
                throw itemError(i, candidateId, SpecialtyManagerImpl.conflict("batch_entry"));
        }
        state.put("releaseRefs", refs);
        Map<String, JSONObject> tags = new HashMap<>();
        JSONArray results = new JSONArray();
        for (int i = 0; i < items.size(); i++) {
            JSONObject member = items.getJSONObject(i);
            String candidateId = member.getString("candidateId");
            try {
                JSONObject record = SpecialtyManagerImpl.prepareRelease(state, "release_publish", member, actor);
                for (JSONObject tag : record.getJSONArray("tagDefinitions").toList(JSONObject.class)) {
                    JSONObject previous = tags.putIfAbsent(SpecialtyCatalog.tagKey(tag), tag);
                    if (previous != null && !previous.equals(tag)) throw SpecialtyManagerImpl.conflict("batch_tag");
                }
                changes.add(record);
                results.add(JSONObject.of("candidateId", candidateId, "ref", record.get("ref"), "contentHash", record.get("contentHash")));
            } catch (ObjectException problem) {
                throw itemError(i, candidateId, problem);
            }
        }
        return JSONObject.of("items", results);
    }
}
