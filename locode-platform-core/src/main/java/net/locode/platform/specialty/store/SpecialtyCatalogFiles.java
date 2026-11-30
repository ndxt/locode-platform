package net.locode.platform.specialty.store;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;

import net.locode.platform.framework.common.PublicationDigest;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Arrays;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

final class SpecialtyCatalogFiles {
    static final String TAG_DIRECTORY = "catalog/tags";

    private SpecialtyCatalogFiles() {}

    record Key(String id, String version) {
        String ref() { return id + "@" + version; }
        String sourcePath() { return "sources-public/" + bucket(id) + "/" + id + "/" + version + ".json"; }
    }

    static Key key(String ref) {
        if (ref == null) throw SpecialtyCatalogGit.error("content");
        String[] parts = ref.split("@", -1);
        if (parts.length != 2 || !validId(parts[0]) ||
                !parts[1].matches("(0|[1-9][0-9]{0,8})(\\.(0|[1-9][0-9]{0,8})){2}")) throw SpecialtyCatalogGit.error("content");
        return new Key(parts[0], parts[1]);
    }

    static boolean validId(String id) {
        return id != null && id.matches("[A-Za-z0-9][A-Za-z0-9._-]{0,95}");
    }

    static String hash(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    static byte[] repositoryReadme() throws IOException {
        try (var input = SpecialtyCatalogFiles.class.getResourceAsStream("/specialty/catalog-readme.md")) {
            if (input == null) throw SpecialtyCatalogGit.error("configuration");
            return input.readAllBytes();
        }
    }

    static String bucket(String id) {
        String hash = hash(id.getBytes(StandardCharsets.UTF_8));
        return hash.substring(0, 2) + "/" + hash.substring(2, 4);
    }

    static byte[] json(Object value) {
        return (JSON.toJSONString(value, JSONWriter.Feature.SortMapEntriesByKeys, JSONWriter.Feature.WriteMapNullValue) + "\n").getBytes(StandardCharsets.UTF_8);
    }

    static JSONObject parse(byte[] bytes) {
        return bytes == null ? null : JSON.parseObject(bytes);
    }

    static JSONObject require(JSONObject data) {
        if (data == null) throw SpecialtyCatalogGit.error("history");
        return data;
    }

    static String tagPath(String dimension, String id) {
        if (!List.of("business", "industry").contains(dimension) || id == null || id.isBlank()) throw SpecialtyCatalogGit.error("content");
        return TAG_DIRECTORY + "/" + tagRelativePath(PublicationDigest.digest(List.of(dimension, id)));
    }

    static String tagRelativePath(String digest) {
        if (digest == null || !digest.matches("[a-f0-9]{64}")) throw SpecialtyCatalogGit.error("content");
        return digest.substring(0, 2) + "/" + digest.substring(2, 4) + "/" + digest + ".json";
    }

    static String entryPath(String id) {
        if (!validId(id)) throw SpecialtyCatalogGit.error("content");
        return "entries/" + bucket(id) + "/" + id + ".md";
    }

    static byte[] markdown(JSONObject entry, String releaseId, int itemNo) {
        JSONObject metadata = new JSONObject(entry);
        String body = metadata.getString("bodyMarkdown");
        if (body == null || metadata.containsKey("_publication")) throw SpecialtyCatalogGit.error("content");
        metadata.remove("bodyMarkdown");
        metadata.put("_publication", JSONObject.of("releaseId", releaseId, "itemNo", itemNo));
        return ("---\n" + new String(json(metadata), StandardCharsets.UTF_8) + "---\n" + body).getBytes(StandardCharsets.UTF_8);
    }

    /** The publication envelope is Git metadata and is excluded from the public entry digest. */
    static JSONObject parseRecord(byte[] bytes, String id) {
        String text = new String(bytes, StandardCharsets.UTF_8);
        int end = text.indexOf("\n---\n", 4);
        if (!text.startsWith("---\n") || end < 4) throw SpecialtyCatalogGit.error("history");
        JSONObject entry = JSON.parseObject(text.substring(4, end));
        JSONObject publication = require(entry.getJSONObject("_publication"));
        entry.remove("_publication");
        entry.put("bodyMarkdown", text.substring(end + 5));
        Key key = key(id + "@" + entry.getString("version"));
        if (!id.equals(entry.getString("entryId")) || !validId(publication.getString("releaseId"))
                || publication.getIntValue("itemNo") < 1) throw SpecialtyCatalogGit.error("history");
        return JSONObject.of("entry", entry, "ref", key.ref(), "contentHash", PublicationDigest.digest(entry),
                "releaseId", publication.getString("releaseId"), "itemNo", publication.getIntValue("itemNo"));
    }

    /** Each shared path has one definition in a release. Touch its Git tree only when it changes. */
    private static String putDefinition(SpecialtyGitTree tree, Map<String, String> definitions, String path,
                                        JSONObject value, boolean immutable) throws IOException {
        String digest = PublicationDigest.digest(value);
        String prior = definitions.putIfAbsent(path, digest);
        if (prior != null) {
            if (!prior.equals(digest)) throw SpecialtyCatalogGit.error("content");
            return digest;
        }
        byte[] existing = tree.get(path);
        if (existing == null || !digest.equals(PublicationDigest.digest(parse(existing)))) {
            if (existing != null && immutable) throw SpecialtyCatalogGit.error("content");
            tree.put(path, json(value));
        }
        return digest;
    }

    static void publish(SpecialtyGitTree tree, JSONObject record, String releaseId, int itemNo,
                        Map<String, String> definitions) throws IOException {
        JSONObject entry = require(record.getJSONObject("entry"));
        Key key = key(record.getString("ref"));
        if (!key.id.equals(entry.getString("entryId")) || !key.version.equals(entry.getString("version"))
                || !PublicationDigest.digest(entry).equals(record.getString("contentHash"))) throw SpecialtyCatalogGit.error("content");
        String path = entryPath(key.id);
        byte[] previous = tree.get(path);
        if (previous != null) {
            Key old = key(parseRecord(previous, key.id).getString("ref"));
            if (compareVersion(key.version, old.version) <= 0) throw SpecialtyCatalogGit.error("content");
        }
        Map<String, String> sourceHashes = new LinkedHashMap<>();
        for (JSONObject card : record.getJSONArray("sources").toList(JSONObject.class)) {
            Key source = key(card.getString("sourceId") + "@" + card.getString("version"));
            String digest = putDefinition(tree, definitions, source.sourcePath(), card, true);
            sourceHashes.put(source.ref(), digest);
        }
        for (JSONObject link : entry.getJSONArray("sourceRefs").toList(JSONObject.class)) {
            if (!sourceHashes.containsKey(link.getString("ref")) || !sourceHashes.get(link.getString("ref"))
                    .equals(link.getString("contentHash"))) throw SpecialtyCatalogGit.error("content");
        }
        Set<String> seen = new HashSet<>();
        for (JSONObject tag : record.getJSONArray("tagDefinitions").toList(JSONObject.class)) {
            String file = tagPath(tag.getString("dimension"), tag.getString("tagId"));
            if (!seen.add(file)) throw SpecialtyCatalogGit.error("content");
            putDefinition(tree, definitions, file, tag, false);
        }
        tree.put(path, markdown(entry, releaseId, itemNo));
    }

    static void withdraw(SpecialtyGitTree tree, JSONObject change) throws IOException {
        Key key = key(change.getString("ref"));
        String path = entryPath(key.id);
        byte[] body = tree.get(path);
        if (body == null) throw SpecialtyCatalogGit.error("content");
        JSONObject current = parseRecord(body, key.id);
        if (!key.ref().equals(current.getString("ref")) || !current.getString("contentHash").equals(change.get("contentHash"))) {
            throw SpecialtyCatalogGit.error("content");
        }
        tree.remove(path);
    }

    private static int compareVersion(String a, String b) {
        return Arrays.compare(Arrays.stream(a.split("\\.")).mapToInt(Integer::parseInt).toArray(),
                Arrays.stream(b.split("\\.")).mapToInt(Integer::parseInt).toArray());
    }
}
