package net.locode.platform.specialty.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.specialty.dao.SpecialtyCatalogDao;
import net.locode.platform.specialty.dto.SpecialtyActor;
import net.locode.platform.specialty.store.SpecialtyCatalogGit;
import net.locode.platform.specialty.store.SpecialtyPrivateArchive;

import java.io.IOException;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/** A bounded view for the existing validation rules: requested refs, their heads, tags and evidence. */
final class SpecialtyWorkingSet {
    private final JSONObject state = JSONObject.of("records",new JSONObject(),"sources",new JSONObject(),
            "candidates",new JSONObject(),"catalogVocabulary",new JSONArray());
    private final Set<String> ids = new LinkedHashSet<>();
    private final Set<String> evidenceIds = new LinkedHashSet<>();
    private final Set<String> tagKeys = new LinkedHashSet<>();
    private final SpecialtyCatalogDao dao;
    private final SpecialtyWorkbenchQueries queries;
    private final SpecialtyPrivateArchive archive;
    private final SpecialtyCatalogGit git;
    private final String commit;

    SpecialtyWorkingSet(SpecialtyCatalogDao dao, SpecialtyWorkbenchQueries queries, SpecialtyPrivateArchive archive,
                        SpecialtyCatalogGit git, String commit) {
        this.dao = dao;
        this.queries = queries;
        this.archive = archive;
        this.git = git;
        this.commit = commit;
    }

    private void entry(JSONObject entry) {
        if (entry == null) return;
        if (entry.getString("entryId") != null) ids.add(entry.getString("entryId"));
        if (entry.get("relations") instanceof JSONArray relations) {
            for (JSONObject relation : relations.toList(JSONObject.class)) reference(relation.getString("ref"));
        }
        tags(entry.getJSONObject("tags"));
    }

    private void tags(JSONObject tags) {
        if (tags == null) return;
        for (String dimension : SpecialtyContent.DIMENSIONS) {
            if (tags.get(dimension) instanceof JSONArray values) {
                for (String id : values.toList(String.class)) tagKeys.add(SpecialtyCatalog.tagKey(
                        JSONObject.of("dimension",dimension,"tagId",id)));
            }
        }
    }

    private void evidence(JSONObject obj) {
        if (obj != null && obj.get("sourceId") != null) evidenceIds.add(obj.getString("sourceId"));
    }

    private void candidate(String id) {
        if (id == null || state.getJSONObject("candidates").containsKey(id)) return;
        JSONObject item = queries.candidate(id);
        if (item != null) addCandidate(item);
    }

    private void addCandidate(JSONObject item) {
        state.getJSONObject("candidates").put(item.getString("candidateId"), item);
        entry(item.getJSONObject("entry"));
        evidence(item.getJSONObject("evidence"));
    }

    private void reference(String ref) {
        if (ref != null && ref.indexOf('@') > 0) ids.add(ref.substring(0,ref.indexOf('@')));
    }

    private void target(String ref) {
        if (ref == null) return;
        int split = ref.lastIndexOf('@');
        if (split < 1) return;
        ids.add(ref.substring(0,split));
        List<String> matching = dao.publishedCandidates(ref.substring(0,split),ref.substring(split + 1));
        matching.forEach(this::candidate);
    }

    JSONObject prepare(String action, JSONObject input, SpecialtyActor actor) throws IOException {
        if (SpecialtyBatchPublication.ACTION.equals(action)) {
            JSONArray members = SpecialtyBatchPublication.members(input);
            List<String> memberIds = members.toList(JSONObject.class).stream().map(item -> item.getString("candidateId")).toList();
            JSONObject snapshots = dao.candidateSnapshots(memberIds, actor.external());
            for (int i = 0; i < memberIds.size(); i++) {
                String id = memberIds.get(i);
                try {
                    JSONObject candidate = queries.candidate(id, snapshots.getJSONObject(id));
                    addCandidate(SpecialtyManagerImpl.requireVisible(candidate, actor));
                } catch (ObjectException problem) {
                    throw SpecialtyBatchPublication.itemError(i, id, problem);
                }
            }
        }
        candidate(input.getString("candidateId"));
        entry(input.getJSONObject("entry"));
        tags(input.getJSONObject("tags"));
        evidence(input);
        evidence(input.getJSONObject("evidence"));
        if (SpecialtyManagerImpl.DELETE_ENTRY.equals(action)) reference(input.getString("ref"));
        else if (input.containsKey("ref")) target(input.getString("ref"));
        if ("entry_source_region_publish".equals(action) && input.get("entries") instanceof JSONArray entries) {
            SpecialtyContent.check(entries.size() <= 100,"entries");
            for (JSONObject item : entries.toList(JSONObject.class)) target(item.getString("ref"));
        }
        JSONObject headVersions = dao.headVersions(List.copyOf(ids));
        for (String id : ids) {
            if (!headVersions.containsKey(id)) continue;
            JSONObject row = git.currentRecord(commit,id);
            if (row != null) state.getJSONObject("records").put(id, row);
        }
        state.put("headVersions",headVersions);
        for (String id : evidenceIds) {
            JSONObject e = archive.evidence(id);
            if (e != null) state.getJSONObject("sources").put(id,e);
        }
        JSONArray vocabulary = state.getJSONArray("catalogVocabulary");
        if ("entry_metadata_publish".equals(action) && input.get("tagDefinitions") instanceof JSONArray defs && !defs.isEmpty()) {
            if (commit != null) vocabulary.addAll(git.vocabulary(commit));
        } else {
            for (String key : tagKeys) {
                JSONArray pair = JSONArray.parseArray(key);
                JSONObject tag = commit == null ? null : git.tag(commit,pair.getString(0),pair.getString(1));
                if (tag != null) vocabulary.add(tag);
            }
        }
        return state;
    }
}
