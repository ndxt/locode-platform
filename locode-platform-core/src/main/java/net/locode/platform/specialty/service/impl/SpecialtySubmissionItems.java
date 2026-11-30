package net.locode.platform.specialty.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;

import net.locode.platform.specialty.dao.SpecialtyCatalogDao;
import net.locode.platform.specialty.store.SpecialtyPrivateArchive;

import java.util.HashMap;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * Freezes only approved excerpts and proposed public records. The original artifacts stay in the
 * application.
 */
final class SpecialtySubmissionItems {
    static final String MANIFEST = "submission";
    static final String ITEM = "submissionItem";
    static final String APPROVED = "submissionApproved";

    private final SpecialtyPrivateArchive archive;
    private final SpecialtyCatalogDao catalog;

    SpecialtySubmissionItems(SpecialtyPrivateArchive archive, SpecialtyCatalogDao catalog) {
        this.archive = archive;
        this.catalog = catalog;
    }

    JSONObject freeze(JSONArray submitted) {
        JSONObject items = new JSONObject();
        for (Object value : submitted) {
            JSONObject raw = SpecialtyContent.object(value, "items");
            SpecialtyContent.fields(
                    raw,
                    "itemId artifactRef anchor excerpt permission proposal rationale entry sources",
                    "targetRef baseHash tagDefinitions");
            JSONObject item = SpecialtyContent.copy(raw);
            String id = SpecialtyContent.token(item.get("itemId"), "itemId");
            SpecialtyContent.check(!items.containsKey(id), "itemId");
            // Store the submitter's citation privately. A workspace path or attachment name is
            // never opened by the server.
            SpecialtyContent.text(item.get("artifactRef"), "artifactRef");
            SpecialtyContent.text(item.get("anchor"), "anchor");
            SpecialtyContent.text(item.get("excerpt"), "excerpt");
            SpecialtyContent.text(item.get("permission"), "permission");
            SpecialtyContent.text(item.get("rationale"), "rationale");
            String proposal = SpecialtyContent.text(item.get("proposal"), "proposal");
            SpecialtyContent.check(Set.of("add", "revise", "reuse").contains(proposal), "proposal");
            if (!proposal.equals("add")) {
                SpecialtyContent.text(item.get("targetRef"), "targetRef");
                SpecialtyContent.check(
                        item.get("baseHash") instanceof String h && h.matches("[0-9a-f]{64}"),
                        "baseHash");
            }
            if (!"reuse".equals(proposal) || !isPublishedSnapshot(item)) {
                JSONObject publicRecord = SpecialtyContent.normalize(item.get("entry"), item.get("sources"));
                item.put("entry", publicRecord.get("entry"));
            }
            items.put(id, archive.store(ITEM, item));
        }
        return items;
    }

    /** An exact copy of the published record can be reused without inventing evidence for older citations. */
    private boolean isPublishedSnapshot(JSONObject item) {
        JSONObject entry = SpecialtyContent.object(item.get("entry"), "entry");
        String baseHash = item.getString("baseHash");
        if (!SpecialtyContent.ref(entry).equals(item.get("targetRef"))
                || !baseHash.equals(SpecialtyContent.hash(entry))
                || !baseHash.equals(catalog.publicHeadHash(SpecialtyContent.entryId(entry.get("entryId"))))) return false;
        Map<String, String> expected = new HashMap<>();
        for (Object raw : SpecialtyContent.array(entry.get("sourceRefs"), "sourceRefs", true)) {
            JSONObject link = SpecialtyContent.object(raw, "sourceRef");
            expected.put(link.getString("ref"), link.getString("contentHash"));
        }
        for (Object raw : SpecialtyContent.array(item.get("sources"), "sources", true)) {
            JSONObject card = SpecialtyContent.object(raw, "source");
            SpecialtyContent.check(SpecialtyContent.hash(card).equals(expected.remove(SpecialtyContent.ref(card))), "sources");
        }
        SpecialtyContent.check(expected.isEmpty(), "sources");
        return true;
    }

    JSONObject decision(
            JSONObject request, JSONObject item, String comments, String locatorPrefix) {
        SpecialtyContent.fields(
                request, "decision", "entry sources tagDefinitions targetRef baseHash");
        String choice = SpecialtyContent.text(request.get("decision"), "decision");
        JSONObject result = JSONObject.of("decision", choice);
        if ("reject".equals(choice) || "pending".equals(choice)) {
            SpecialtyContent.check(comments != null && !comments.isBlank(), "reviewComments");
            return "pending".equals(choice) ? null : result;
        }
        SpecialtyContent.check(Set.of("add", "revise", "reuse").contains(choice), "decision");
        JSONObject snapshot = new JSONObject();
        if (!"add".equals(choice)) {
            String ref = SpecialtyContent.text(request.get("targetRef"), "targetRef");
            int sep = ref.lastIndexOf('@');
            SpecialtyContent.check(sep > 0, "targetRef");
            String targetId = SpecialtyContent.entryId(ref.substring(0, sep));
            SpecialtyCatalogDao.PublicHead target = catalog.publicHead(targetId);
            if (target == null
                    || !ref.equals(targetId + "@" + catalog.headVersion(targetId))
                    || !target.contentHash().equals(request.get("baseHash"))) {
                throw SpecialtyManagerImpl.conflict("base_changed");
            }
            result.put("targetRef", ref);
            result.put("baseHash", target.contentHash());
            if ("reuse".equals(choice)) return result;
            snapshot.put("baseRef", ref);
            snapshot.put("baseHash", target.contentHash());
        }
        JSONObject normalized =
                SpecialtyContent.normalize(
                        request.getOrDefault("entry", item.get("entry")),
                        request.getOrDefault("sources", item.get("sources")));
        JSONObject entry = normalized.getJSONObject("entry");
        if ("add".equals(choice) && catalog.headVersion(entry.getString("entryId")) != null) {
            throw SpecialtyManagerImpl.conflict("base_changed");
        }
        if ("revise".equals(choice)) {
            String ref = snapshot.getString("baseRef");
            String[] parts = ref.split("@", 2);
            SpecialtyContent.check(
                    parts[0].equals(entry.getString("entryId"))
                            && SpecialtyContent.compareVersion(entry.getString("version"), parts[1])
                                    > 0,
                    "entry.version");
        }
        snapshot.putAll(normalized);
        snapshot.put(
                "tagDefinitions",
                SpecialtyContent.array(
                        request.getOrDefault(
                                "tagDefinitions",
                                item.getOrDefault("tagDefinitions", new JSONArray())),
                        "tagDefinitions",
                        false));
        snapshot.put(
                "evidence",
                JSONObject.of(
                        "locator",
                        locatorPrefix
                                + "/"
                                + item.getString("artifactRef")
                                + "#"
                                + item.getString("anchor"),
                        "permission",
                        item.getString("permission"),
                        "excerpt",
                        item.getOrDefault("excerpt", item.get("anchor")),
                        "allowExternalAgent",
                        false));
        snapshot.put("rationale", item.getString("rationale"));
        result.put("approvedRef", archive.store(APPROVED, snapshot));
        return result;
    }

    static String status(JSONObject items, JSONObject decisions) {
        boolean accepted = false;
        for (String id : items.keySet()) {
            JSONObject decision = decisions.getJSONObject(id);
            if (decision == null) return "reviewing";
            accepted |= decision.containsKey("approvedRef");
        }
        return accepted ? "ready" : "no_release";
    }

    static JSONObject retained(JSONObject oldRefs, JSONObject newRefs, JSONObject oldDecisions) {
        JSONObject retained = new JSONObject();
        for (String id : oldDecisions.keySet()) {
            JSONObject decision = oldDecisions.getJSONObject(id);
            if (Objects.equals(oldRefs.get(id), newRefs.get(id))) retained.put(id, decision);
        }
        return retained;
    }
}
