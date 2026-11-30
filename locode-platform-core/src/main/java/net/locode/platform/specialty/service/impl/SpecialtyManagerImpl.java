package net.locode.platform.specialty.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.specialty.dto.SpecialtyActor;
import net.locode.platform.specialty.service.SpecialtyManager;
import net.locode.platform.specialty.service.SpecialtyRelationalManager;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.util.*;

@Service("specialtyManager")
public class SpecialtyManagerImpl implements SpecialtyManager {
    static final String DELETE_ENTRY = "entry_delete";
    private static final String SOURCE_REGION_PUBLISH = "entry_source_region_publish";
    private static final String METADATA_PUBLISH = "entry_metadata_publish";
    private static final List<String> PUBLIC_READS = List.of("search", "read", "facets");
    private static final List<String> PRIVATE_READS = List.of("candidate_list", "candidate_read", "merge_preview", "operation_read");
    private final SpecialtyRelationalManager relational;

    @Value("${locode.specialty.maintenance-read-only:false}")
    private boolean maintenanceReadOnly;

    public SpecialtyManagerImpl(SpecialtyRelationalManager relational) {
        this.relational = relational;
    }

    static List<String> allowed(SpecialtyActor actor) {
        List<String> actions = new ArrayList<>(PUBLIC_READS);
        if (actor.id() == null || Collections.disjoint(actor.roles(), List.of("editor", "publisher"))) return actions;
        actions.addAll(PRIVATE_READS);
        if (actor.roles().contains("editor")) actions.addAll(List.of("source_register", "candidate_create", "candidate_update", "candidate_delete"));
        if (actor.roles().contains("publisher")) {
            actions.add("release_publish");
            actions.add(SpecialtyBatchPublication.ACTION);
            if (actor.roles().contains("editor")) actions.add(SOURCE_REGION_PUBLISH);
            if ("web".equals(actor.channel())) {
                actions.add("release_withdraw");
                actions.add(DELETE_ENTRY);
                if (actor.roles().contains("editor")) actions.add(METADATA_PUBLISH);
            }
        }
        return actions;
    }

    @Override
    public JSONObject execute(String action, JSONObject input, SpecialtyActor actor) {
        SpecialtyActor actual = actor == null ? new SpecialtyActor(null, List.of(), "anonymous") : actor;
        List<String> actions = allowed(actual);
        if ("capabilities".equals(action)) {
            if ("web".equals(actual.channel()) && actual.roles().contains("publisher")) actions.add("submission_review");
            return JSONObject.of("id", actual.id(), "roles", actual.roles(), "channel", actual.channel(), "actions", actions);
        }
        if (!actions.contains(action)) throw SpecialtyContent.error(actual.id() == null ? ResponseData.ERROR_USER_NOT_LOGIN : ResponseData.ERROR_FORBIDDEN, "forbidden");
        JSONObject command = input == null ? new JSONObject() : SpecialtyContent.copy(input);
        if (maintenanceReadOnly && !PUBLIC_READS.contains(action) && !PRIVATE_READS.contains(action))
            throw SpecialtyContent.error(ResponseData.ERROR_FIELD_INPUT_CONFLICT, "write_frozen");
        return relational.execute(action, command, actual);
    }

    private static boolean visible(JSONObject candidate, SpecialtyActor actor) {
        return !actor.external() || Boolean.TRUE.equals(candidate.getJSONObject("evidence").get("allowExternalAgent"));
    }

    private static JSONObject candidate(JSONObject state, JSONObject input, SpecialtyActor actor) {
        JSONObject item = state.getJSONObject("candidates").getJSONObject(SpecialtyContent.text(input.get("candidateId"), "candidateId"));
        return requireVisible(item, actor);
    }

    static JSONObject requireVisible(JSONObject item, SpecialtyActor actor) {
        if (item == null || !visible(item, actor)) throw SpecialtyContent.error(ResponseData.ERROR_NOT_FOUND, "candidate_missing");
        return item;
    }

    static ObjectException conflict(String message) {
        return SpecialtyContent.error(ResponseData.ERROR_FIELD_INPUT_CONFLICT, message);
    }

    private static void checkRevision(JSONObject item, JSONObject input) {
        Object revision = input.get("expectedRevision");
        if (!(revision instanceof Integer || revision instanceof Long) || ((Number)revision).longValue() != item.getLongValue("revision")) throw conflict("revision");
    }

    static JSONObject preview(JSONObject item, JSONObject base) {
        JSONObject before = base == null ? new JSONObject() : base.getJSONObject("entry");
        JSONObject after = item.getJSONObject("entry");
        JSONArray changes = new JSONArray();
        Set<String> fields = new LinkedHashSet<>(after.keySet());
        fields.addAll(before.keySet());
        for (String field : fields) {
            if (!Objects.equals(before.get(field), after.get(field))) {
                changes.add(JSONObject.of("field", field, "before", before.get(field), "after", after.get(field)));
            }
        }
        return JSONObject.of("candidateId", item.get("candidateId"), "revision", item.get("revision"), "baseRef", item.get("baseRef"),
                "before", before.isEmpty() ? null : before, "after", after, "changes", changes);
    }

    static JSONObject evidence(JSONObject source, JSONObject state, SpecialtyActor actor) {
        JSONObject sources = state.getJSONObject("sources");
        if (source.containsKey("sourceId")) {
            JSONObject previous = sources.getJSONObject(source.getString("sourceId"));
            if (previous == null || actor.external() && !Boolean.TRUE.equals(previous.get("allowExternalAgent"))) {
                throw SpecialtyContent.error(ResponseData.ERROR_NOT_FOUND, "source_missing");
            }
            return previous;
        }
        String locator = SpecialtyContent.text(source.get("locator"), "locator");
        String permission = SpecialtyContent.text(source.get("permission"), "permission");
        boolean external = Boolean.TRUE.equals(source.get("allowExternalAgent"));
        if (actor.external() && !external) throw SpecialtyContent.error(ResponseData.ERROR_FORBIDDEN, "source_forbidden");
        JSONObject record = JSONObject.of("locator", locator, "permission", permission, "allowExternalAgent", external);
        if (source.containsKey("excerpt")) {
            SpecialtyContent.check(source.get("excerpt") instanceof String, "excerpt");
            if (!source.getString("excerpt").isBlank()) record.put("excerpt", source.get("excerpt"));
        }
        String id = "src-" + SpecialtyContent.hash(record);
        record.put("sourceId", id);
        sources.putIfAbsent(id, record);
        return sources.getJSONObject(id);
    }

    private static JSONObject versionFields(JSONObject input, JSONObject previous) {
        JSONObject result = previous == null ? new JSONObject() : previous.clone();
        result.putAll(input);
        return result;
    }

    static JSONObject edit(JSONObject state, String action, JSONObject input, SpecialtyActor actor) {
        JSONObject previous = null;
        if ("candidate_update".equals(action)) {
            previous = candidate(state, input, actor);
            checkRevision(previous, input);
            requireMutable(previous);
        }
        JSONObject fields = versionFields(input, previous);
        JSONObject edited = SpecialtyContent.normalize(fields.get("entry"), fields.get("sources"));
        JSONObject entry = edited.getJSONObject("entry");
        edited.put("evidence", evidence(SpecialtyContent.object(fields.get("evidence"), "evidence"), state, actor));
        edited.put("rationale", SpecialtyContent.text(fields.get("rationale"), "rationale"));
        Object base = fields.get("baseRef");
        if (base != null) SpecialtyContent.text(base, "baseRef");
        edited.put("baseRef", base);
        edited.put("suggestions", SpecialtyContent.suggestions(fields.getOrDefault("suggestions", new JSONArray()), entry));
        JSONArray proposed = new JSONArray();
        if (input.containsKey("tagDefinitions")) proposed = SpecialtyContent.array(input.get("tagDefinitions"), "tagDefinitions", false);
        else if (previous != null) {
            for (JSONObject tag : previous.getJSONArray("tagDefinitions").toList(JSONObject.class)) {
                if (entry.getJSONObject("tags").getJSONArray(tag.getString("dimension")).contains(tag.get("tagId"))) proposed.add(tag);
            }
        }
        Map<String, JSONObject> vocabulary = SpecialtyCatalog.vocabulary(state);
        JSONArray definitions = SpecialtyCatalog.definitions(proposed, entry, vocabulary);
        JSONObject tagBaseline = new JSONObject();
        for (JSONObject tag : definitions.toList(JSONObject.class)) {
            String k = SpecialtyCatalog.tagKey(tag);
            tagBaseline.put(k, SpecialtyContent.hash(vocabulary.get(k)));
        }
        edited.put("tagDefinitions", definitions);
        edited.put("tagBaseline", tagBaseline);
        String id = previous == null ? UUID.randomUUID().toString() : previous.getString("candidateId");
        JSONArray authors = previous == null ? new JSONArray() : new JSONArray(previous.getJSONArray("authors"));
        if (!authors.contains(actor.id())) authors.add(actor.id());
        edited.put("authors", authors);
        edited.put("candidateId", id);
        edited.put("revision", previous == null ? 1L : previous.getLongValue("revision") + 1);
        edited.put("status", "draft");
        baseline(state, edited, true);
        state.getJSONObject("candidates").put(id, edited);
        return edited;
    }

    private static void baseline(JSONObject state, JSONObject candidate, boolean draft) {
        JSONObject records = state.getJSONObject("records");
        JSONObject entry = candidate.getJSONObject("entry");
        String entryId = entry.getString("entryId");
        JSONObject base = records.getJSONObject(entryId);
        String headVersion = state.getJSONObject("headVersions").getString(entryId);
        if (!Objects.equals(candidate.get("baseRef"), headVersion == null ? null : entryId + "@" + headVersion) ||
                headVersion != null && SpecialtyContent.compareVersion(entry.getString("version"), headVersion) <= 0) throw conflict("base_changed");
        JSONArray inherited = base == null ? null : base.getJSONObject("entry").getJSONArray("relations");
        JSONObject batchRefs = state.getJSONObject("releaseRefs");
        for (JSONObject relation : entry.getJSONArray("relations").toList(JSONObject.class)) {
            String ref = relation.getString("ref");
            int separator = ref.indexOf('@');
            String id = ref.substring(0, separator);
            JSONObject current = records.getJSONObject(id);
            if (current != null && inherited != null && inherited.contains(relation)) continue;
            String planned = batchRefs == null ? null : batchRefs.getString(id);
            if (planned != null) {
                if (!planned.equals(ref)) throw conflict("batch_relation");
            } else if (current == null || !ref.equals(current.get("ref"))) {
                // A draft can name a future peer. Publication requires its exact confirmed or same-release ref.
                String head = state.getJSONObject("headVersions").getString(id);
                if (!draft || head != null && SpecialtyContent.compareVersion(ref.substring(separator + 1), head) <= 0)
                    throw SpecialtyContent.error(ResponseData.ERROR_NOT_FOUND, "entry_missing");
            }
        }
        Map<String, JSONObject> known = SpecialtyCatalog.vocabulary(state);
        for (JSONObject tag : candidate.getJSONArray("tagDefinitions").toList(JSONObject.class)) {
            String key = SpecialtyCatalog.tagKey(tag);
            String currentHash = SpecialtyContent.hash(known.get(key));
            if (!currentHash.equals(candidate.getJSONObject("tagBaseline").get(key)) && !currentHash.equals(SpecialtyContent.hash(tag))) throw conflict("tag_changed");
        }
    }

    private static void requireMutable(JSONObject item) {
        if (!"draft".equals(item.getString("status"))) throw conflict("immutable");
    }

    static JSONObject deleteCandidate(JSONObject state, JSONObject input, SpecialtyActor actor) {
        JSONObject item = candidate(state, input, actor);
        checkRevision(item, input);
        requireMutable(item);
        String id = item.getString("candidateId");
        state.getJSONObject("candidates").remove(id);
        return JSONObject.of("candidateId", id, "deleted", true,
                "allowExternalAgent", item.getJSONObject("evidence").getBooleanValue("allowExternalAgent"));
    }

    static JSONObject prepareRelease(JSONObject state, String action, JSONObject input, SpecialtyActor actor) {
        if ("release_withdraw".equals(action)) {
            JSONObject record = SpecialtyCatalog.published(state, SpecialtyContent.text(input.get("ref"), "ref"));
            if (!record.get("contentHash").equals(input.get("expectedHash"))) throw conflict("hash_changed");
            SpecialtyContent.text(input.get("reason"), "reason");
            for (Object raw : state.getJSONObject("candidates").values()) {
                JSONObject item = (JSONObject)raw;
                if ("published".equals(item.get("status")) && record.get("ref").equals(SpecialtyContent.ref(item.getJSONObject("entry")))) {
                    item.put("status", "withdrawn");
                    item.put("revision", item.getLongValue("revision") + 1);
                }
            }
            return record;
        }
        JSONObject item;
        if (METADATA_PUBLISH.equals(action)) {
            item = edit(state, "candidate_create", SpecialtyMetadataEdit.prepare(state, input), actor);
        } else {
            item = candidate(state, input, actor);
            checkRevision(item, input);
            requireMutable(item);
            if (!item.get("contentHash").equals(input.get("contentHash"))) throw conflict("revision");
            // A draft may have been saved under older authoring rules. Recheck it before freezing the release.
            JSONObject checked = SpecialtyContent.normalize(item.get("entry"), item.get("sources"));
            if (!item.get("contentHash").equals(checked.get("contentHash"))) throw conflict("revision");
        }
        baseline(state, item, false);
        return publishRecord(item, actor);
    }

    private static JSONObject publishRecord(JSONObject item, SpecialtyActor actor) {
        item.put("directPublication", JSONObject.of("publisher", actor.id(), "revision", item.getLongValue("revision"),
                "contentHash", item.get("contentHash"), "at", new Date()));
        item.put("status", "published");
        item.put("revision", item.getLongValue("revision") + 1);
        return publicRecord(item);
    }

    static JSONObject publicRecord(JSONObject item) {
        return JSONObject.of("ref", SpecialtyContent.ref(item.getJSONObject("entry")), "contentHash", item.get("contentHash"),
                "entry", item.get("entry"), "sources", item.get("sources"), "tagDefinitions", item.get("tagDefinitions"));
    }

    static JSONObject prepareSourceRegionRelease(JSONObject state, JSONObject input, SpecialtyActor actor, JSONArray publicChanges) {
        SpecialtyContent.fields(input, "entries sourceRegion operationId", "");
        String sourceRegion = SpecialtyContent.sourceRegion(input.get("sourceRegion"));
        JSONArray entries = SpecialtyContent.array(input.get("entries"), "entries", true);
        SpecialtyContent.check(entries.size() <= 100, "entries");
        JSONArray released = new JSONArray();
        Set<String> requested = new HashSet<>();
        for (Object raw : entries) {
            JSONObject baseline = SpecialtyContent.object(raw, "entries");
            SpecialtyContent.check(requested.add(SpecialtyContent.text(baseline.get("ref"), "ref")), "entries");
            JSONObject change = SpecialtyMetadataEdit.prepareSourceRegion(state, baseline, sourceRegion);
            JSONObject candidate = edit(state, "candidate_create", change, actor);
            baseline(state, candidate, false);
            JSONObject record = publishRecord(candidate, actor);
            publicChanges.add(record);
            released.add(JSONObject.of("ref", record.get("ref"), "contentHash", record.get("contentHash")));
        }
        return JSONObject.of("entries", released);
    }
}
