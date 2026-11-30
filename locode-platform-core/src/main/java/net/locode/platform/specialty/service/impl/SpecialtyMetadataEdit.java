package net.locode.platform.specialty.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;

import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/** Construct a successor from the issued content and its existing private evidence. */
final class SpecialtyMetadataEdit {
    private static final int MAX_VERSION_COMPONENT = 999_999_999;

    private SpecialtyMetadataEdit() {}

    static JSONObject prepare(JSONObject state, JSONObject input) {
        SpecialtyContent.fields(input, "ref expectedHash tags customerContext operationId", "tagDefinitions sourceRegion");
        String ref = SpecialtyContent.text(input.get("ref"), "ref");
        String expectedHash = SpecialtyContent.text(input.get("expectedHash"), "expectedHash");
        JSONObject published = SpecialtyCatalog.published(state, ref);
        if (!expectedHash.equals(published.getString("contentHash"))) {
            throw SpecialtyContent.error(ResponseData.ERROR_FIELD_INPUT_CONFLICT, "hash_changed");
        }
        JSONObject previous = published.getJSONObject("entry");
        JSONObject entry = SpecialtyContent.copy(previous);
        JSONObject tags = SpecialtyContent.object(input.get("tags"), "tags");
        JSONArray proposed = SpecialtyContent.array(input.getOrDefault("tagDefinitions", new JSONArray()), "tagDefinitions", false);
        JSONArray newTags = resolveTags(tags, proposed, SpecialtyCatalog.vocabulary(state));
        entry.put("tags", tags);
        Object customerContext = input.get("customerContext");
        if (customerContext == null) {
            entry.remove("customerContext");
        } else {
            SpecialtyCustomerFacet.validateContext(SpecialtyContent.object(customerContext, "customerContext"));
            entry.put("customerContext", customerContext);
        }
        if (input.containsKey("sourceRegion")) {
            Object region = input.get("sourceRegion");
            if (region == null) entry.remove("sourceRegion");
            else entry.put("sourceRegion", SpecialtyContent.sourceRegion(region));
        }
        if (tags.equals(previous.getJSONObject("tags"))
                && Objects.equals(customerContext, previous.get("customerContext"))
                && Objects.equals(entry.get("sourceRegion"), previous.get("sourceRegion"))) {
            throw SpecialtyContent.error(ResponseData.ERROR_FIELD_INPUT_CONFLICT, "metadata_unchanged");
        }
        JSONObject change = successor(state, published, entry);
        change.put("tagDefinitions", newTags);
        return change;
    }

    static JSONObject prepareSourceRegion(JSONObject state, JSONObject baseline, String sourceRegion) {
        SpecialtyContent.fields(baseline, "ref expectedHash", "");
        JSONObject record = SpecialtyCatalog.published(state, SpecialtyContent.text(baseline.get("ref"), "ref"));
        if (!record.get("contentHash").equals(SpecialtyContent.text(baseline.get("expectedHash"), "expectedHash"))) {
            throw SpecialtyContent.error(ResponseData.ERROR_FIELD_INPUT_CONFLICT, "hash_changed");
        }
        JSONObject entry = SpecialtyContent.copy(record.getJSONObject("entry"));
        if (sourceRegion.equals(entry.get("sourceRegion"))) {
            throw SpecialtyContent.error(ResponseData.ERROR_FIELD_INPUT_CONFLICT, "metadata_unchanged");
        }
        entry.put("sourceRegion", sourceRegion);
        JSONObject change = successor(state, record, entry);
        change.put("rationale", I18nSupport.getMessage("error.specialty.source_region_rationale"));
        return change;
    }

    private static JSONObject successor(JSONObject state, JSONObject published, JSONObject entry) {
        entry.put("version", nextVersion(entry.getString("version")));
        String ref = published.getString("ref");
        return JSONObject.of("entry", entry, "sources", published.getJSONArray("sources"),
                "evidence", JSONObject.of("sourceId", sourceId(state, ref)), "baseRef", ref,
                "rationale", I18nSupport.getMessage("error.specialty.metadata_rationale"));
    }

    private static String nextVersion(String value) {
        String[] version = value.split("\\.");
        int patch = Integer.parseInt(version[2]);
        if (patch < MAX_VERSION_COMPONENT) return version[0] + "." + version[1] + "." + (patch + 1);
        int minor = Integer.parseInt(version[1]);
        if (minor < MAX_VERSION_COMPONENT) return version[0] + "." + (minor + 1) + ".0";
        int major = Integer.parseInt(version[0]);
        SpecialtyContent.check(major < MAX_VERSION_COMPONENT, "version");
        return (major + 1) + ".0.0";
    }

    private static String sourceId(JSONObject state, String ref) {
        for (Object raw : state.getJSONObject("candidates").values()) {
            JSONObject candidate = (JSONObject) raw;
            if ("published".equals(candidate.getString("status"))
                    && ref.equals(SpecialtyContent.ref(candidate.getJSONObject("entry")))) {
                return candidate.getJSONObject("evidence").getString("sourceId");
            }
        }
        throw SpecialtyContent.error(ResponseData.ERROR_FIELD_INPUT_CONFLICT, "metadata_evidence_missing");
    }

    private static JSONArray resolveTags(JSONObject tags, JSONArray proposed, Map<String, JSONObject> vocabulary) {
        SpecialtyContent.normalizeTags(tags);
        JSONArray newTags = new JSONArray();
        Set<String> requested = new HashSet<>();
        for (Object raw : proposed) {
            JSONObject tag = SpecialtyContent.object(raw, "tagDefinitions");
            SpecialtyContent.fields(tag, "dimension tagId label aliases", "");
            String dimension = SpecialtyContent.text(tag.get("dimension"), "dimension");
            String id = SpecialtyContent.token(tag.get("tagId"), "tagId");
            SpecialtyContent.check(SpecialtyContent.DIMENSIONS.contains(dimension), "dimension");
            JSONArray selected = tags.getJSONArray(dimension);
            String key = SpecialtyCatalog.tagKey(tag);
            SpecialtyContent.check(selected.contains(id) && requested.add(key), "tagId");
            if (vocabulary.containsKey(key)) {
                throw SpecialtyContent.error(ResponseData.ERROR_FIELD_INPUT_CONFLICT, "metadata_tag_existing", id);
            }
            String label = SpecialtyContent.text(tag.get("label"), "label").strip();
            List<String> aliases = SpecialtyContent.strings(tag.get("aliases"), "aliases", false);
            List<JSONObject> matching = vocabulary.values().stream()
                    .filter(known -> dimension.equals(known.getString("dimension")) && matchesName(known, label))
                    .toList();
            if (!matching.isEmpty()) {
                if (matching.size() > 1) {
                    throw SpecialtyContent.error(ResponseData.ERROR_FIELD_INPUT_CONFLICT, "metadata_tag_ambiguous", label);
                }
                selected.remove(id);
                selected.add(matching.get(0).getString("tagId"));
            } else {
                tag.put("label", label);
                for (String alias : aliases) {
                    if (vocabulary.values().stream().anyMatch(known -> dimension.equals(known.getString("dimension")) && matchesName(known, alias))) {
                        throw SpecialtyContent.error(ResponseData.ERROR_FIELD_INPUT_CONFLICT, "metadata_tag_ambiguous", alias);
                    }
                }
                vocabulary.put(key, tag);
                newTags.add(tag);
            }
        }
        SpecialtyContent.normalizeTags(tags);
        for (String dimension : SpecialtyContent.DIMENSIONS) {
            for (String tagId : tags.getJSONArray(dimension).toList(String.class)) {
                if (!vocabulary.containsKey(SpecialtyCatalog.tagKey(JSONObject.of("dimension", dimension, "tagId", tagId)))) {
                    throw SpecialtyContent.error(ResponseData.ERROR_FIELD_INPUT_CONFLICT, "metadata_tag_missing", tagId);
                }
            }
        }
        return newTags;
    }

    private static boolean matchesName(JSONObject tag, String name) {
        String expected = name.strip().toLowerCase(Locale.ROOT);
        return expected.equals(tag.getString("label").strip().toLowerCase(Locale.ROOT))
                || expected.equals(tag.getString("tagId").strip().toLowerCase(Locale.ROOT))
                || tag.getJSONArray("aliases").toList(String.class).stream()
                        .anyMatch(alias -> expected.equals(alias.strip().toLowerCase(Locale.ROOT)));
    }
}
