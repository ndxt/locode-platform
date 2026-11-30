package net.locode.platform.specialty.service.impl.search;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.PublicationDigest;
import net.locode.platform.specialty.store.SpecialtyCatalogGit;
import org.apache.http.HttpHost;
import org.eclipse.jgit.api.Git;
import org.elasticsearch.client.RestClient;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

class SpecialtyDiscoveryBoundaryTest {
    private static final String REQUESTED = "GB 7788.1-2026";
    private static final String DAY = "2026-11-27";
    private static final String INDEX = SpecialtySearchTest.INDEX;

    private static JSONObject record(String id, String number, String role, String subject, JSONObject validity) {
        JSONObject doc = SpecialtySearchTest.record(id, "1.0.0", "通用凭证核对", validity);
        JSONObject entry = doc.getJSONObject("entry");
        entry.put("tags", JSONObject.of("industry", JSONArray.of("government"), "business", new JSONArray()));
        JSONObject card = doc.getJSONArray("sources").getJSONObject(0);
        card.putAll(JSONObject.of("sourceId", "source." + id, "sourceKind", "standard", "documentNumber", number));
        JSONObject link = entry.getJSONArray("sourceRefs").getJSONObject(0);
        link.put("ref", "source." + id + "@1.0.0");
        link.put("contentHash", PublicationDigest.digest(card));
        if (role != null) link.putAll(JSONObject.of("role", role, "subjects", JSONArray.of(subject), "validity", validity,
                "claim", "核对凭证", "supports", JSONArray.of("/summary")));
        doc.put("contentHash", PublicationDigest.digest(entry));
        return doc;
    }

    @Test void preservesIssuingSeriesAndPartAcrossEditions() {
        var exact = SpecialtySearchProjection.standardNumber(REQUESTED);
        Assertions.assertTrue(exact.versioned());
        Assertions.assertEquals(exact.family(), SpecialtySearchProjection.standardNumber("GB 7788.1—2012").family());
        var yearless = SpecialtySearchProjection.standardNumber("GB 7788.1");
        Assertions.assertEquals(exact.family(), yearless.family());
        Assertions.assertFalse(yearless.versioned());
        for (String other : List.of("GB/T 7788.1-2026", "GB 7788.2-2026", "GB 7788-2026", "GB 7789.1-2026",
                "GB 7788.1-20", "GB 7788.1-2026（征求意见稿）")) {
            var parsed = SpecialtySearchProjection.standardNumber(other);
            Assertions.assertTrue(parsed == null || !exact.family().equals(parsed.family()), other);
        }
    }

    @Test @EnabledIfEnvironmentVariable(named = "LOCODE_TEST_SPECIALTY_ES_PORT", matches = "[0-9]+")
    void ranksAcrossPagesAndKeepsLegacyDiscoveryTraceableToThePublishedRecord(@TempDir Path directory) throws Exception {
        int port = Integer.parseInt(System.getenv("LOCODE_TEST_SPECIALTY_ES_PORT"));
        JSONObject now = JSONObject.of("mode", "period", "from", "2026-01-01");
        JSONObject expired = JSONObject.of("mode", "period", "from", "2012-01-01", "until", "2026-01-01");
        JSONObject unknown = JSONObject.of("mode", "unknown");
        JSONObject legacy = record("legacy", REQUESTED, null, null, now);
        JSONObject partTwo = record("part-two", "GB 7788.2-2026", "primary", "甲", now);
        JSONObject transition = record("part-two-notice", "GB 7789.1-2026", "transition", "乙", now);
        partTwo.getJSONArray("sources").addAll(transition.getJSONArray("sources"));
        partTwo.getJSONObject("entry").getJSONArray("sourceRefs").addAll(transition.getJSONObject("entry").getJSONArray("sourceRefs"));
        partTwo.put("contentHash", PublicationDigest.digest(partTwo.get("entry")));
        List<JSONObject> examples = List.of(
                record("exact-a", REQUESTED, "primary", "甲", now),
                record("exact-b", REQUESTED, "primary", "甲", now),
                legacy, record("earlier-edition", "GB 7788.1-2012", "primary", "甲", expired),
                partTwo,
                record("other-scheme", "GB/T 7788.1-2026", "primary", "甲", now),
                record("adjacent", "GB 7789.1-2026", "primary", "甲", now),
                record("unknown", "GB 7790-2026", "primary", "甲", unknown));
        Map<String, JSONObject> documents = new LinkedHashMap<>();
        for (JSONObject doc : examples) {
            String id = doc.getJSONObject("entry").getString("entryId");
            documents.put(id, SpecialtySearchProjection.project(doc, documents.size() + 1));
        }
        try (RestClient client = RestClient.builder(new HttpHost("127.0.0.1", port)).build();
             Git bare = Git.init().setBare(true).setDirectory(directory.resolve("published.git").toFile()).call()) {
            SpecialtySearchEngine es = new SpecialtySearchEngine(client);
            Assertions.assertEquals("specialty-shadow", es.request("GET", "/", null).getString("cluster_name"));
            es.create(INDEX, 1, 0);
            try {
                es.switchAlias(null, INDEX);
                es.bulk(INDEX, documents.size(), documents);
                es.refresh(INDEX);
                var catalog = new SpecialtySearchTest.Catalog();
                catalog.uuid = es.generationId(INDEX);
                catalog.ready(documents.size(), documents.size());
                var manager = new SpecialtySearchManagerImpl(catalog, es);
                JSONObject query = JSONObject.of("documentNumber", REQUESTED, "date", DAY, "limit", 1);
                List<String> order = new ArrayList<>();
                JSONObject page = manager.search(query);
                Assertions.assertEquals(4, page.getIntValue("total"));
                String cursor = page.getString("nextCursor");
                Assertions.assertThrows(ObjectException.class, () -> manager.search(
                        JSONObject.of("documentNumber", REQUESTED, "date", DAY, "limit", 1, "cursor", cursor, "sourceMatchMode", "strict")));
                while (true) {
                    JSONObject row = page.getJSONArray("items").getJSONObject(0);
                    String id = row.getJSONObject("entry").getString("entryId");
                    order.add(id);
                    Assertions.assertEquals(order.size() <= 2 ? "applicable" : "related", row.get("sourceMatch"));
                    if ("legacy".equals(id)) {
                        JSONObject why = row.getJSONArray("matchedSourceRefs").getJSONObject(0);
                        Assertions.assertTrue(why.getJSONArray("reasons").containsAll(List.of("unverified-role", "unverified-period")));
                        Assertions.assertFalse(why.containsKey("role"));
                        Assertions.assertFalse(why.containsKey("validity"));
                        var git = new SpecialtyCatalogGit(bare.getRepository(), "main", null, null);
                        String commit = git.prepare(null, "legacy-release", JSONArray.of(legacy), 1_700_000_000_000L);
                        git.publish(null, commit);
                        JSONObject read = git.read(commit, id);
                        Assertions.assertEquals(read.get("ref"), row.get("ref"));
                        Assertions.assertEquals(read.get("contentHash"), row.get("contentHash"));
                        Assertions.assertEquals(legacy.get("entry"), read.get("entry"));
                    }
                    if (!page.containsKey("nextCursor")) break;
                    query.put("cursor", page.get("nextCursor"));
                    page = manager.search(query);
                }
                Assertions.assertEquals(List.of("exact-b", "exact-a", "legacy", "earlier-edition"), order);
                JSONObject allEditions = manager.search(JSONObject.of("documentNumber", "GB 7788.1"));
                Assertions.assertEquals(4, allEditions.getIntValue("total"));
                for (JSONObject item : allEditions.getJSONArray("items").toList(JSONObject.class)) {
                    Assertions.assertTrue(item.getJSONArray("matchedSourceRefs").getJSONObject(0)
                            .getJSONArray("reasons").contains("edition-unspecified"));
                }
                query.remove("cursor");
                query.put("sourceMatchMode", "strict");
                Assertions.assertEquals(2, manager.search(query).getIntValue("total"));
                for (JSONObject hard : List.of(JSONObject.of("sourceSubject", "乙"), JSONObject.of("sourceRole", "context"),
                        JSONObject.of("clause", "8.2.3"), JSONObject.of("sourceRef", "source.part-two@1.0.0"))) {
                    hard.put("documentNumber", REQUESTED);
                    Assertions.assertEquals(0, manager.search(hard).getIntValue("total"), hard.toString());
                }
                for (JSONObject restriction : List.of(JSONObject.of("sourceSubject", "乙"), JSONObject.of("sourceRole", "transition"))) {
                    restriction.put("documentNumber", "GB 7788.2-2026");
                    Assertions.assertEquals(0, manager.search(restriction).getIntValue("total"), restriction.toString());
                }
                JSONObject notice = manager.search(JSONObject.of("documentNumber", "GB 7789.1-2026",
                        "sourceRole", "transition", "sourceSubject", "乙"));
                Assertions.assertEquals(1, notice.getIntValue("total"));
                JSONArray noticeRefs = notice.getJSONArray("items").getJSONObject(0).getJSONArray("matchedSourceRefs");
                Assertions.assertEquals(1, noticeRefs.size());
                Assertions.assertEquals("source.part-two-notice@1.0.0", noticeRefs.getJSONObject(0).get("ref"));
                JSONObject dateOnly = manager.search(JSONObject.of("date", DAY));
                Assertions.assertEquals(6, dateOnly.getIntValue("total"));
                for (JSONObject row : dateOnly.getJSONArray("items").toList(JSONObject.class)) {
                    Assertions.assertFalse(Set.of("earlier-edition", "unknown").contains(row.getJSONObject("entry").getString("entryId")));
                    Assertions.assertFalse(row.containsKey("sourceMatch"));
                    Assertions.assertFalse(row.containsKey("matchedSourceRefs"));
                }
            } finally {
                es.request("DELETE", "/" + INDEX, null);
            }
        }
    }
}
