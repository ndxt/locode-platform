package net.locode.platform.ontology.utils;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import org.apache.commons.lang3.StringUtils;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;

/** Design approval binds content, not inferred business facts or permission to execute actions. */
public final class OntologyDesignReview {
    public static final String FIELD = "x-design-review";

    private OntologyDesignReview() { }

    public static String hash(JSONObject definition) {
        JSONObject content = JSONObject.parseObject(definition.toJSONString());
        content.remove(FIELD);
        JSONObject version = OntologyDocumentValues.object(content, "version");
        if (version != null) version.remove("state");
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(
                    JSONObject.toJSONString(canonical(content)).getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException(error);
        }
    }

    public static JSONObject stage(JSONObject definition, JSONObject revisions, String user) {
        return JSONObject.of("reviewId", UUID.randomUUID().toString(), "status", "staged",
                "contentHash", hash(definition), "draftRevisions", JSONObject.parseObject(revisions.toJSONString()),
                "stagedBy", user, "stagedAt", new Date());
    }

    public static JSONObject approve(JSONObject definition, JSONObject revisions, String reviewId,
                                     String contentHash, String user, String comment) {
        JSONObject receipt = OntologyDocumentValues.object(definition, FIELD);
        if (receipt == null || !"staged".equals(receipt.getString("status"))
                || StringUtils.isBlank(reviewId) || !reviewId.equals(receipt.getString("reviewId"))
                || StringUtils.isBlank(contentHash) || !contentHash.equals(receipt.getString("contentHash"))
                || !contentHash.equals(hash(definition)) || !sameRevisions(revisions, OntologyDocumentValues.object(receipt, "draftRevisions"))) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "ONT-REV-701 评审记录失效，请重新暂存并评审");
        }
        if (StringUtils.isBlank(comment) || comment.length() > 4000) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "评审说明必填且不超过4000字符");
        }
        JSONObject approved = JSONObject.parseObject(receipt.toJSONString());
        approved.put("status", "approved");
        approved.put("approvedBy", user);
        approved.put("approvedAt", new Date());
        approved.put("comment", comment.trim());
        return approved;
    }

    public static void requireApproved(JSONObject definition, JSONObject revisions) {
        JSONObject receipt = OntologyDocumentValues.object(definition, FIELD);
        if (receipt == null || !"approved".equals(receipt.getString("status"))
                || !hash(definition).equals(receipt.getString("contentHash"))
                || !sameRevisions(revisions, OntologyDocumentValues.object(receipt, "draftRevisions"))) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "ONT-REV-702 当前草稿尚未完成有效设计评审");
        }
    }

    /** JSON round trips may turn small Long revisions into Integer values. */
    public static boolean sameRevisions(JSONObject expected, JSONObject actual) {
        return expected != null && actual != null
                && JSONObject.toJSONString(canonical(expected))
                .equals(JSONObject.toJSONString(canonical(actual)));
    }

    /** Deterministic serialization: sort map keys recursively so hashes survive key-order reshuffles. */
    private static Object canonical(Object value) {
        if (value instanceof Map<?, ?> map) {
            Map<String, Object> sorted = new TreeMap<>();
            map.forEach((key, item) -> sorted.put(key.toString(), canonical(item)));
            return sorted;
        }
        if (value instanceof List<?> list) {
            List<Object> result = new ArrayList<>();
            list.forEach(item -> result.add(canonical(item)));
            return result;
        }
        return value;
    }
}
