package net.locode.platform.im.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.im.dao.ImAgentConversationDao;
import net.locode.platform.im.service.ImAgentConversationManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.util.*;

@Service("imAgentConversationManager")
@Transactional(isolation = Isolation.REPEATABLE_READ)
public class ImAgentConversationManagerImpl implements ImAgentConversationManager {
    @Autowired private ImAgentConversationDao conversationDao;
    @Autowired private ApplicationInfoDao applicationInfoDao;

    private static ObjectException error(int code, String key) {
        return new ObjectException(code, I18nSupport.getMessage(key));
    }

    private ApplicationInfo scope(String app, String owner) {
        if (app == null || owner == null) throw error(403, "im.agent.denied");
        ApplicationInfo info = applicationInfoDao.getObjectById(app);
        if (info == null) throw error(403, "im.agent.denied");
        SecurityMetadata.assertTenantUser(info.getTopUnit(), owner);
        return info;
    }

    private String scopeKey(String app, String tenant, String owner) {
        return UUID.nameUUIDFromBytes(JSONArray.of(app, tenant, owner).toJSONString()
            .getBytes(StandardCharsets.UTF_8)).toString().replace("-", "");
    }

    private JSONObject metadata(String id, String owner) {
        JSONObject row = conversationDao.metadata(id, owner);
        if (row == null) throw error(404, "im.agent.denied");
        JSONObject meta = JSON.parseObject(row.getString("content"));
        ApplicationInfo app = scope(meta.getString("applicationId"), owner);
        if (!app.getTopUnit().equals(meta.getString("topUnit"))) throw error(403, "im.agent.denied");
        return row;
    }

    @Override public JSONArray list(String applicationId, String owner) {
        ApplicationInfo app = scope(applicationId, owner);
        return summaries(conversationDao.list(scopeKey(applicationId, app.getTopUnit(), owner), owner));
    }

    @Override public JSONArray listPage(String applicationId, String owner, int limit, Long beforeTime, String beforeId) {
        if (limit < 1 || limit > 51 || (beforeTime == null) != (beforeId == null)
            || (beforeTime != null && (beforeTime < 0 || !beforeId.matches("[a-zA-Z0-9_-]{1,32}"))))
            throw error(400, "im.agent.invalid");
        ApplicationInfo app = scope(applicationId, owner);
        return summaries(conversationDao.listPage(scopeKey(applicationId, app.getTopUnit(), owner), owner,
            limit, beforeTime, beforeId));
    }

    private JSONArray summaries(JSONArray rows) {
        JSONArray result = new JSONArray();
        for (Object item : rows) {
            JSONObject row = (JSONObject) item;
            JSONObject meta = JSON.parseObject(row.getString("content"));
            result.add(JSONObject.of("sessionId", row.getString("msgId"), "revision", meta.getString("revision"),
                "title", meta.getString("title"), "profileId", meta.getString("profileId"), "updatedAt", row.get("sendTime"),
                "cursorTime", row.getDate("sendTime") == null ? null : row.getDate("sendTime").getTime(), "work", meta.getJSONObject("work")));
        }
        return result;
    }

    @Override public JSONObject get(String id, String owner) {
        JSONObject row = metadata(id, owner);
        JSONObject meta = JSON.parseObject(row.getString("content"));
        return JSONObject.of("revision", meta.getString("revision"), "state", readState(id, owner, meta));
    }

    private JSONObject readState(String id, String owner, JSONObject meta) {
        String revision = meta.getString("revision");
        List<JSONObject> parts = new ArrayList<>();
        for (Object item : conversationDao.parts(id, owner)) parts.add((JSONObject) item);
        parts.sort(Comparator.comparingInt(part -> JSON.parseObject(part.getString("extraParams")).getIntValue("index")));
        if (parts.size() != meta.getIntValue("parts")) throw error(409, "im.agent.changed");
        StringBuilder text = new StringBuilder();
        for (int index = 0; index < parts.size(); index++) {
            JSONObject extra = JSON.parseObject(parts.get(index).getString("extraParams"));
            if (!revision.equals(extra.getString("revision")) || extra.getIntValue("index") != index)
                throw error(409, "im.agent.changed");
            text.append(parts.get(index).getString("content"));
        }
        return JSON.parseObject(text.toString());
    }

    @Override public JSONObject save(String id, String applicationId, String revision, JSONObject state, String owner) {
        if (id == null || !id.matches("[a-zA-Z0-9_-]{1,32}") || state == null)
            throw error(400, "im.agent.invalid");
        ApplicationInfo app = scope(applicationId, owner);
        JSONObject session = state.getJSONObject("session");
        JSONArray messages = state.getJSONArray("messages");
        if (session == null || messages == null || messages.size() > 200 || !id.equals(session.getString("id")))
            throw error(400, "im.agent.invalid");
        if (!Set.of("session", "messages").containsAll(state.keySet()) ||
            !Set.of("id", "profileId", "applicationId", "topUnit", "userId", "title", "createdAt", "updatedAt",
                "messageCount", "attachments", "capabilityMode", "policyDigest", "modelProvider", "model",
                "knowledgeBaseId", "knowledgeFileIds", "turnLeaseUntil", "formDraft").containsAll(session.keySet())) throw error(400, "im.agent.invalid");
        if (session.containsKey("formDraft")) {
            if (!(session.get("formDraft") instanceof JSONObject form)
                || !Set.of("formId", "revision", "optApiId", "definitionDigest", "createdAt", "expiresAt", "values", "execution", "selections", "parameterStatus").containsAll(form.keySet())
                || !(form.get("values") instanceof JSONObject)
                || !String.valueOf(form.get("formId")).matches("[a-f0-9]{32}")
                || !String.valueOf(form.get("revision")).matches("[a-f0-9]{32}")
                || !String.valueOf(form.get("optApiId")).matches("[a-zA-Z0-9_-]{1,128}")
                || !String.valueOf(form.get("definitionDigest")).matches("[a-f0-9]{64}")
                || !(form.get("createdAt") instanceof String)
                || !(form.get("expiresAt") instanceof String)) throw error(400, "im.agent.invalid");
            if (form.containsKey("parameterStatus") && !Set.of("needs_input", "ready").contains(form.getString("parameterStatus")))
                throw error(400, "im.agent.invalid");
            if (form.getJSONObject("values").toJSONString().length() > 32000) throw error(413, "im.agent.limit");
            if (form.containsKey("execution")) {
                if (!(form.get("execution") instanceof JSONObject execution)
                    || !Set.of("status", "result", "asyncRun").containsAll(execution.keySet())
                    || (execution.containsKey("asyncRun") && !(execution.get("asyncRun") instanceof Boolean))
                    || !Set.of("submitting", "received", "unknown").contains(execution.getString("status"))) throw error(400, "im.agent.invalid");
                if (execution.toJSONString().length() > 18000) throw error(413, "im.agent.limit");
            }
            if (form.containsKey("selections") && (!(form.get("selections") instanceof JSONArray selections)
                || selections.size() > 3 || selections.toJSONString().length() > 32000))
                throw error(400, "im.agent.invalid");
            // Conversation progress is never an authorization grant; DDE checks the actual caller.
        }
        Set<String> pageRequestIds = new HashSet<>();
        for (Object item : messages) {
            if (!(item instanceof JSONObject message) || !Set.of("user", "assistant").contains(message.getString("role"))
                || !(message.get("content") instanceof String)
                || !Set.of("id", "role", "content", "createdAt", "navigation", "capabilityReferences", "analyses", "formReceipt").containsAll(message.keySet()))
                throw error(400, "im.agent.invalid");
            ImPageActionRecord.validate(message, applicationId, pageRequestIds);
            if (message.containsKey("analyses")) {
                if (!"assistant".equals(message.getString("role"))
                    || !(message.get("analyses") instanceof JSONArray analyses) || analyses.size() > 4)
                    throw error(400, "im.agent.invalid");
                for (Object result : analyses) {
                    if (!(result instanceof JSONObject analysis)
                        || !Set.of("id", "chart", "source", "columns", "rows", "context", "returnedRows", "displayTruncated").containsAll(analysis.keySet())
                        || !(analysis.get("chart") instanceof JSONObject chart)
                        || !Set.of("kind", "category", "value").equals(chart.keySet())
                        || !Set.of("table", "column", "bar", "line").contains(chart.getString("kind"))
                        || !(analysis.get("source") instanceof JSONObject)
                        || !(analysis.get("rows") instanceof JSONArray rows) || rows.size() > 200
                        || !(analysis.get("columns") instanceof JSONArray columns) || columns.size() > 12
                        || !(analysis.get("context") instanceof JSONArray context) || context.size() > 24)
                        throw error(400, "im.agent.invalid");
                    if (analysis.toJSONString().length() > 100000) throw error(413, "im.agent.limit");
                }
            }
        }
        // Identity is always assigned by Java, never restored from a client snapshot.
        session.put("userId", owner); session.put("applicationId", applicationId); session.put("topUnit", app.getTopUnit());
        String text = state.toJSONString();
        if (text.length() > 262144) throw error(413, "im.agent.limit");
        JSONObject old = conversationDao.metadata(id, owner);
        if ((old == null && revision != null) || (old != null && !JSON.parseObject(old.getString("content")).getString("revision").equals(revision)))
            throw error(409, "im.agent.changed");
        JSONObject previousState = null;
        if (old != null) {
            JSONObject previousMeta = JSON.parseObject(metadata(id, owner).getString("content"));
            if (!applicationId.equals(previousMeta.getString("applicationId"))) throw error(403, "im.agent.denied");
            // Older snapshots and those containing private history/receipts require comparison.
            boolean hasReceipts = messages.stream().anyMatch(item -> ((JSONObject) item).containsKey("formReceipt"));
            if (hasReceipts || !Boolean.FALSE.equals(previousMeta.getBoolean("protectedMessages")))
                previousState = readState(id, owner, previousMeta);
        }
        boolean protectedMessages = verifyMessageHistory(messages, session, previousState);
        List<String> chunks = split(text);
        String next = UuidOpt.getUuidAsString32();
        String title = session.getString("title");
        JSONObject meta = JSONObject.of("revision", next, "applicationId", applicationId, "topUnit", app.getTopUnit(),
            "profileId", session.getString("profileId"), "title", title == null ? "" : title.substring(0,
                title.offsetByCodePoints(0, Math.min(title.codePointCount(0, title.length()), 100))), "parts", chunks.size(), "work", workSummary(session));
        // Omission is safe and merely requires reading the prior parts on the next write.
        if (!protectedMessages && meta.toJSONString().length() + 26 <= 900)
            meta.put("protectedMessages", false);
        if (meta.toJSONString().length() > 900) throw error(400, "im.agent.invalid");
        if (old == null) conversationDao.insert(id, scopeKey(applicationId, app.getTopUnit(), owner), owner, "agent-session", meta.toJSONString(), null);
        else if (conversationDao.replaceMetadata(id, owner, old.getString("content"), meta.toJSONString()) != 1)
            throw error(409, "im.agent.changed");
        conversationDao.clearParts(id, owner);
        for (int index = 0; index < chunks.size(); index++) conversationDao.insertPart(id, owner, next, index, chunks.get(index));
        return JSONObject.of("revision", next);
    }

    private static boolean hasPrivateHistory(JSONObject message) {
        if (!message.getString("content").isEmpty() || message.containsKey("analyses")) return true;
        if (message.containsKey("formReceipt") || message.get("navigation") instanceof JSONArray nav && !nav.isEmpty())
            return false;
        if (message.get("capabilityReferences") instanceof JSONObject refs) {
            for (String key : List.of("apis", "forms", "navigation"))
                if (refs.get(key) instanceof JSONArray values && !values.isEmpty()) return false;
        }
        return true;
    }

    /** Content already held for this owner is immutable. Fresh replies may contain only
     * issued controls or a typed receipt matching the formal form execution. */
    private boolean verifyMessageHistory(JSONArray messages, JSONObject session, JSONObject previousState) {
        List<JSONObject> previousPrivate = new ArrayList<>();
        Map<String, JSONObject> previousReceipts = new HashMap<>();
        if (previousState != null) {
            for (Object item : previousState.getJSONArray("messages")) {
                JSONObject message = (JSONObject) item;
                if (hasPrivateHistory(message)) previousPrivate.add(message);
                if (message.containsKey("formReceipt"))
                    previousReceipts.put(message.getString("id"), message);
            }
        }
        JSONObject previousForm = previousState == null ? null : previousState.getJSONObject("session").getJSONObject("formDraft");
        int index = 0;
        boolean protectedMessages = false;
        Set<String> receiptIds = new HashSet<>();
        for (Object item : messages) {
            JSONObject message = (JSONObject) item;
            if (hasPrivateHistory(message)) {
                if (index >= previousPrivate.size()) throw error(400, "im.agent.invalid");
                JSONObject previous = previousPrivate.get(index++);
                for (String key : List.of("id", "role", "createdAt", "content", "analyses"))
                    if (!Objects.equals(message.get(key), previous.get(key))) throw error(400, "im.agent.invalid");
                protectedMessages = true;
            }
            if (!message.containsKey("formReceipt")) continue;
            protectedMessages = true;
            String messageId = message.getString("id");
            if (!"assistant".equals(message.getString("role")) || hasPrivateHistory(message)
                || messageId == null || !receiptIds.add(messageId)
                || !(message.get("formReceipt") instanceof JSONObject receipt)) throw error(400, "im.agent.invalid");
            JSONObject old = previousReceipts.remove(messageId);
            if (old != null) {
                if (!old.equals(message)) throw error(400, "im.agent.invalid");
                continue;
            }
            verifyFormReceipt(receipt, message.getJSONObject("capabilityReferences"), session.getJSONObject("formDraft"), previousForm);
        }
        if (index != previousPrivate.size() || !previousReceipts.isEmpty()) throw error(400, "im.agent.invalid");
        return protectedMessages;
    }

    private void verifyFormReceipt(JSONObject receipt, JSONObject references, JSONObject form, JSONObject previous) {
        if (!(receipt.get("formId") instanceof String id) || !id.matches("[a-f0-9]{32}")
            || previous == null || !id.equals(previous.get("formId"))
            || !(previous.get("execution") instanceof JSONObject claim)
            || references == null || !(references.get("forms") instanceof JSONArray forms) || forms.size() != 1
            || !(forms.get(0) instanceof JSONObject ref)
            || !Objects.equals(ref.get("optApiId"), previous.get("optApiId"))
            || !Objects.equals(ref.get("definitionDigest"), previous.get("definitionDigest"))) throw error(400, "im.agent.invalid");
        if ("unknown".equals(receipt.get("status")) && receipt.keySet().equals(Set.of("formId", "status"))
            && form == null && Set.of("submitting", "unknown").contains(claim.getString("status"))) return;
        if (!"submitting".equals(claim.get("status")) || !"received".equals(receipt.get("status"))
            || form == null || !id.equals(form.get("formId"))
            || !Objects.equals(form.get("revision"), previous.get("revision"))
            || !Objects.equals(form.get("optApiId"), previous.get("optApiId"))
            || !Objects.equals(form.get("definitionDigest"), previous.get("definitionDigest"))
            || !(form.get("execution") instanceof JSONObject execution)) throw error(400, "im.agent.invalid");
        JSONObject expected = new JSONObject(execution);
        expected.put("formId", id);
        if (!expected.equals(receipt)) throw error(400, "im.agent.invalid");
    }

    /** Bounded projection in the existing metadata row; no parameters, messages or receipt data. */
    private JSONObject workSummary(JSONObject session) {
        JSONObject work = new JSONObject();
        if (session.getString("policyDigest") != null) work.put("policyDigest", session.getString("policyDigest"));
        if (session.getString("turnLeaseUntil") != null) work.put("turnLeaseUntil", session.getString("turnLeaseUntil"));
        JSONObject form = session.getJSONObject("formDraft");
        if (form != null) {
            JSONObject summary = JSONObject.of("expiresAt", form.getString("expiresAt"));
            if (form.getString("parameterStatus") != null) summary.put("parameterStatus", form.getString("parameterStatus"));
            JSONObject execution = form.getJSONObject("execution");
            if (execution != null) {
                summary.put("executionStatus", execution.getString("status"));
                summary.put("asyncRun", execution.getBooleanValue("asyncRun"));
                if (execution.get("result") instanceof JSONObject result && result.get("code") instanceof Number code)
                    summary.put("resultCode", code);
            }
            work.put("form", summary);
        }
        return work;
    }

    static List<String> split(String text) {
        List<String> parts = new ArrayList<>();
        for (int start = 0; start < text.length();) {
            int end = Math.min(start + 900, text.length());
            if (end < text.length() && Character.isHighSurrogate(text.charAt(end - 1))) end--;
            parts.add(text.substring(start, end)); start = end;
        }
        return parts;
    }

    @Override public void delete(String id, String revision, String owner) {
        JSONObject row = metadata(id, owner);
        if (!JSON.parseObject(row.getString("content")).getString("revision").equals(revision)
            || conversationDao.deleteMetadata(id, owner, row.getString("content")) != 1) throw error(409, "im.agent.changed");
        conversationDao.clearParts(id, owner);
    }
}
