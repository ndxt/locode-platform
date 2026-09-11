package net.locode.platform.ontology.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.ontology.service.OntologyAccess;
import net.locode.platform.ontology.service.OntologyCandidateManager;
import net.locode.platform.ontology.utils.OntologyDesignReview;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.Set;
import java.util.List;
import java.util.Comparator;

/** Separate document type: candidates never enter OntologyDraftStore's merged definition. */
@Service
@Transactional
public class OntologyCandidateManagerImpl implements OntologyCandidateManager {
    public static final String DOC_TYPE = "ontoCandidate";
    @Autowired private ApplicationDocumentManager documents;
    @Autowired private OntologyAccess access;

    @Override
    @Transactional(readOnly = true)
    public JSONObject list(String applicationId, String moduleId, Integer requestedOffset, Integer requestedLimit) {
        access.requireModule(applicationId, moduleId, true);
        int offset = requestedOffset == null ? 0 : requestedOffset;
        int limit = requestedLimit == null ? 50 : requestedLimit;
        if (offset < 0 || limit < 1 || limit > 200) throw invalid("offset 必须非负，limit 必须在 1～200 之间");
        List<ApplicationDocument> rows = documents.listDocumentSummaries(applicationId, moduleId, DOC_TYPE)
                .stream().sorted(Comparator.comparing(ApplicationDocument::getDocName)).toList();
        int start = Math.min(offset, rows.size());
        int end = start + Math.min(limit, rows.size() - start);
        JSONArray items = new JSONArray();
        for (ApplicationDocument row : rows.subList(start, end)) {
            JSONObject candidate = documents.getDocumentJson(applicationId, moduleId, DOC_TYPE, row.getDocName());
            if (candidate == null) throw invalid("候选清单已变化，请重新读取");
            JSONObject item = new JSONObject();
            for (String key : List.of("candidateId", "category", "status", "revision", "contentHash", "updatedBy", "updatedAt"))
                item.put(key, candidate.get(key));
            items.add(item);
        }
        boolean hasMore = end < rows.size();
        return JSONObject.of("applicationId", applicationId, "moduleId", moduleId, "candidates", items,
                "total", rows.size(), "offset", offset, "limit", limit, "returned", items.size(),
                "hasMore", hasMore, "nextOffset", hasMore ? end : null);
    }

    @Override
    @Transactional(readOnly = true)
    public JSONObject get(String applicationId, String moduleId, String candidateId) {
        access.requireModule(applicationId, moduleId, true);
        checkId(candidateId);
        return documents.getDocumentJson(applicationId, moduleId, DOC_TYPE, candidateId);
    }

    @Override
    public JSONObject save(String applicationId, String moduleId, String candidateId, long baseVersion,
                           String category, JSONObject content, JSONObject evidence) {
        access.requireModule(applicationId, moduleId, true);
        checkId(candidateId);
        if (category == null || !Set.of("objects", "properties", "links", "actions", "lifecycles", "functions").contains(category)
                || content == null || content.isEmpty() || evidence == null || evidence.isEmpty()) {
            throw invalid("候选类别、内容和来源依据不能为空");
        }
        ApplicationDocument row = documents.lockDocument(applicationId, moduleId, DOC_TYPE, candidateId);
        JSONObject stored = read(row, baseVersion);
        JSONObject payload = JSONObject.of("category", category, "content", content, "evidence", evidence);
        String hash = OntologyDesignReview.hash(payload);
        if (!hash.equals(stored.getString("contentHash"))) {
            JSONArray history = stored.getJSONArray("history");
            if (history == null) history = new JSONArray();
            if (stored.containsKey("contentHash")) {
                JSONObject previous = JSONObject.parseObject(stored.toJSONString());
                previous.remove("history");
                history.add(previous);
            }
            stored = JSONObject.of("candidateId", candidateId, "category", category, "content", content,
                    "evidence", evidence, "contentHash", hash, "status", "pending", "history", history);
        }
        stored.put("revision", baseVersion + 1);
        stored.put("updatedBy", access.currentUser());
        stored.put("updatedAt", new Date());
        return write(row, stored);
    }

    @Override
    public JSONObject decide(String applicationId, String moduleId, String candidateId, long baseVersion,
                             String contentHash, String decision, String reason) {
        access.requireModule(applicationId, moduleId, true);
        checkId(candidateId);
        if (decision == null || !Set.of("accepted", "rejected", "deferred").contains(decision)
                || StringUtils.isBlank(reason) || reason.length() > 4000) throw invalid("确认结果及理由不合法");
        ApplicationDocument row = documents.lockDocument(applicationId, moduleId, DOC_TYPE, candidateId);
        JSONObject stored = read(row, baseVersion);
        if (StringUtils.isBlank(contentHash) || !contentHash.equals(stored.getString("contentHash")))
            throw invalid("ONT-REV-701 候选内容已变化，请重新核对");
        JSONObject payload = JSONObject.of("category", stored.get("category"), "content", stored.get("content"),
                "evidence", stored.get("evidence"));
        if (!contentHash.equals(OntologyDesignReview.hash(payload))) throw invalid("候选内容与 hash 不一致");
        JSONArray reviews = stored.getJSONArray("reviews");
        if (reviews == null) { reviews = new JSONArray(); stored.put("reviews", reviews); }
        reviews.add(JSONObject.of("contentHash", contentHash, "decision", decision, "reason", reason.trim(),
                "user", access.currentUser(), "time", new Date()));
        stored.put("status", decision);
        stored.put("revision", baseVersion + 1);
        stored.put("updatedBy", access.currentUser());
        stored.put("updatedAt", new Date());
        return write(row, stored);
    }

    private JSONObject read(ApplicationDocument row, long expected) {
        JSONObject stored = StringUtils.isBlank(row.getDocContent()) ? JSONObject.of("revision", 0)
                : JSONObject.parseObject(row.getDocContent());
        if (expected < 0 || expected != stored.getLongValue("revision")) throw invalid("ONT-VER-301 候选修订冲突");
        return stored;
    }

    private JSONObject write(ApplicationDocument row, JSONObject stored) {
        String content = stored.toJSONString();
        if (content.getBytes(StandardCharsets.UTF_8).length > 1024 * 1024) throw invalid("候选及历史超过1MiB，请拆分候选");
        documents.updateLockedDocument(row, content, access.currentUser(), new Date());
        return JSONObject.parseObject(content);
    }

    private void checkId(String id) {
        if (id == null || !id.matches("[A-Za-z0-9][A-Za-z0-9_.-]{0,99}")) throw invalid("候选标识不合法");
    }

    private ObjectException invalid(String message) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, message);
    }
}
