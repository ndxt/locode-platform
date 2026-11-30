package net.locode.platform.specialty.service.impl.search;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import org.elasticsearch.client.RestClient;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;

import net.locode.platform.framework.common.PublicationDigest;
import net.locode.platform.specialty.service.SpecialtySearchCatalog;

import org.apache.http.HttpHost;

import java.time.LocalDate;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Set;

class SpecialtySearchTest {
    static final String INDEX = SpecialtySearchEngine.ALIAS + "-v003";
    static final String TAG = SpecialtySearchProjection.tagKey("industry", "government");
    static final JSONObject DEFINITION = JSONObject.of("dimension", "industry", "tagId", "government", "label", "政务", "aliases", JSONArray.of("政务服务"));
    static final Map<String, JSONObject> VOCAB = Map.of(TAG, DEFINITION);

    static JSONObject record(String id, String version, String title, JSONObject validity) {
        String source = "ref-card@1.0.0";
        JSONObject card = JSONObject.of("sourceKind", "standard", "sourceId", "ref-card", "version", "1.0.0", "documentNumber", "GB/T 44890—2024", "title", "办理规范",
                "anchors", JSONArray.of(JSONObject.of("id", "clause", "locator", "第 8.2.2 节", "text", "资料核查"), JSONObject.of("id", "unused", "locator", "omit-me")));
        JSONObject entry = JSONObject.of("entryId", id, "version", version, "kind", "table-pattern", "title", title, "aliases", JSONArray.of("旧别名"),
                "summary", "摘要", "bodyMarkdown", "可用正文", "sourceRegion", "江苏省/南京市", "generationTargets", JSONArray.of("requirement"),
                "applicability", JSONObject.of("validity", validity), "customerContext", JSONObject.of("organizationType", "enterprise", "ownership", "state-owned"),
                "details", JSONObject.of("entities", JSONArray.of(JSONObject.of("key", "PAY", "columns", JSONArray.of("WATER_METER")))),
                "sourceRefs", JSONArray.of(JSONObject.of("ref", source, "anchor", "clause", "contentHash", PublicationDigest.digest(card))));
        return JSONObject.of("entry", entry, "ref", id + "@" + version, "sources", JSONArray.of(card), "tagDefinitions", JSONArray.of(DEFINITION),
                "contentHash", PublicationDigest.digest(entry), "evidence", JSONObject.of("private", "secretPrivateEvidence"));
    }

    static JSONObject marchHead(String id) {
        return SpecialtySearchProjection.project(record(id, "1.0.1", "三月取水许可",
                JSONObject.of("mode", "period", "from", "2026-03-01", "until", "2026-04-01")), 2);
    }

    @Test void acceptsOnlyNumberedGenerationsOfTheConfiguredSpecialtyAlias() {
        Assertions.assertEquals("locode-specialty", SpecialtySearchEngine.ALIAS);
        for (String valid : List.of("locode-specialty-v001", "locode-specialty-v999")) SpecialtySearchEngine.physical(valid);
        for (String invalid : List.of("locode-specialty", "locode-specialty-v000", "locode-specialty-v000001", "locode-specialty-v1",
                "locode-specialty-v001*", "locode-specialty-v001,other", "locode-specialty-logs-v001", "../other")) {
            Assertions.assertThrows(IllegalArgumentException.class, () -> SpecialtySearchEngine.physical(invalid));
        }
    }

    @Test void projectsPublicFieldsAndTheValidityOfThisEntry() {
        var record = record("water", "1.0.0", "供水", JSONObject.of("mode", "unknown"));
        JSONObject entry = record.getJSONObject("entry");
        entry.getJSONObject("details").put("privateNote", "not-a-domain-field");
        entry.getJSONObject("applicability").put("conditions", JSONArray.of("结算期已结束"));
        JSONObject doc = JSONObject.parseObject(SpecialtySearchProjection.project(record, 1).toJSONString());
        for (String forbidden : List.of("secretPrivateEvidence", "omit-me", "not-a-domain-field"))
            Assertions.assertFalse(doc.toJSONString().contains(forbidden));
        Assertions.assertTrue(doc.getJSONArray("body").contains("结算期已结束"));
        Assertions.assertTrue(doc.getJSONArray("body").contains("WATER_METER"));
        Assertions.assertTrue(doc.getJSONArray("fieldCodeKeys").contains(SpecialtySearchProjection.digest("PAY.WATER_METER")));
        Assertions.assertTrue(doc.getJSONArray("citations").getJSONObject(0).getJSONArray("clauseKeys").contains(SpecialtySearchProjection.clauseKey("8.2.2")));
        Assertions.assertTrue(doc.getJSONArray("sourceRegions").contains("江苏省"));
        Assertions.assertFalse(doc.containsKey("validityDays"));
        var period = marchHead("water").getJSONObject("validityDays");
        Assertions.assertEquals(LocalDate.parse("2026-03-01").toEpochDay(), period.getLongValue("gte"));
        Assertions.assertEquals(LocalDate.parse("2026-04-01").toEpochDay(), period.getLongValue("lt"));
    }

    private static JSONObject period(String from, String until) {
        return JSONObject.of("mode", "period", "from", from, "until", until);
    }

    private static JSONObject scopedRecord() {
        JSONObject record = record("scoped", "1.0.0", "分期验收",
                period("2026-01-01", "2027-01-01"));
        JSONObject original = record.getJSONArray("sources").getJSONObject(0);
        JSONObject primary = record.getJSONObject("entry").getJSONArray("sourceRefs").getJSONObject(0);
        primary.putAll(JSONObject.of("role", "primary", "claim", "甲类项目受理条件",
                "subjects", JSONArray.of("甲类项目"), "supports", JSONArray.of("/details", "/applicability"),
                "validity", period("2026-03-01", "2026-04-01")));
        JSONObject transition = JSONObject.of("sourceId", "edition", "version", "1.0.0",
                "title", "换版公告", "documentNumber", "公告乙", "anchors", JSONArray.of(
                JSONObject.of("id", "switch", "locator", "第3条"),
                JSONObject.of("id", "next", "locator", "第4条")));
        JSONObject link = JSONObject.of("ref", "edition@1.0.0", "anchor", "switch", "role", "transition",
                "claim", "乙类项目切换", "subjects", JSONArray.of("乙类项目"), "supports", JSONArray.of("/applicability"),
                "validity", period("2026-04-01", "2026-08-01"),
                "contentHash", PublicationDigest.digest(transition));
        JSONObject future = new JSONObject(link);
        future.putAll(JSONObject.of("anchor", "next", "role", "primary", "subjects", JSONArray.of("丙类项目"),
                "validity", period("2027-02-01", "2027-03-01")));
        record.getJSONArray("sources").add(transition);
        record.getJSONObject("entry").getJSONArray("sourceRefs").addAll(List.of(link, future));
        Assertions.assertEquals(PublicationDigest.digest(original), primary.getString("contentHash"));
        record.put("contentHash", PublicationDigest.digest(record.getJSONObject("entry")));
        return record;
    }

    @Test void filtersAndReportsOnlyTheSameDatedCitation() {
        JSONObject projected = JSONObject.parseObject(SpecialtySearchProjection.project(scopedRecord(), 3).toJSONString());
        JSONArray citations = projected.getJSONArray("citations");
        JSONObject primary = JSONObject.of("documentNumber", "GB/T 44890-2024", "clause", "8.2.2",
                "sourceSubject", "甲类项目", "sourceRef", "ref-card@1.0.0#clause", "date", "2026-03-31");
        SpecialtySourceFilter filter = SpecialtySourceFilter.from(primary);
        JSONArray found = filter.matching(citations, period("2026-01-01", "2027-01-01"));
        Assertions.assertEquals(1, found.size());
        Assertions.assertEquals("primary", found.getJSONObject(0).getString("role"));
        Assertions.assertEquals(JSONArray.of("/details", "/applicability"), found.getJSONObject(0).get("supports"));
        Assertions.assertFalse(found.getJSONObject(0).containsKey("numberKey"));
        Assertions.assertFalse(found.getJSONObject(0).containsKey("validityDays"));
        for (JSONObject miss : List.of(JSONObject.of("documentNumber", "公告乙", "date", "2026-04-01"),
                JSONObject.of("documentNumber", "公告乙", "clause", "第4条", "sourceRole", "transition"),
                JSONObject.of("documentNumber", "公告乙", "sourceSubject", "甲类项目"),
                JSONObject.of("sourceRef", "edition@1.0.0#next", "dateFrom", "2026-01-01", "dateTo", "2027-12-31"),
                JSONObject.of("sourceRef", "edition@1.0.0#switch", "sourceRole", "primary"),
                JSONObject.of("documentNumber", "GB/T 44890-2024", "date", "2026-04-01"))) {
            miss.put("sourceMatchMode", "strict");
            Assertions.assertTrue(SpecialtySourceFilter.from(miss).matching(citations, period("2026-01-01", "2027-01-01")).isEmpty(), miss.toString());
        }
        JSONObject transition = JSONObject.of("documentNumber", "公告乙", "sourceRole", "transition",
                "date", "2026-04-01", "clause", "第3条", "sourceSubject", "乙类项目");
        Assertions.assertEquals("switch", SpecialtySourceFilter.from(transition).matching(citations, period("2026-01-01", "2027-01-01")).getJSONObject(0).get("anchor"));
        JSONArray legacy = JSONObject.parseObject(marchHead("legacy").toJSONString()).getJSONArray("citations");
        JSONObject numberOnly = JSONObject.of("sourceMatchMode", "strict", "documentNumber", "GB/T 44890-2024");
        Assertions.assertFalse(SpecialtySourceFilter.from(numberOnly).matching(legacy, period("2026-03-01", "2026-04-01")).getJSONObject(0).containsKey("role"));
        numberOnly.put("date", "2026-03-02");
        Assertions.assertTrue(SpecialtySourceFilter.from(numberOnly).matching(legacy, period("2026-03-01", "2026-04-01")).isEmpty());
    }

    @Test void searchesUnnumberedSourcesByRefAndClauseWithoutInventingDatesOrNumbers() {
        JSONObject record = scopedRecord();
        JSONObject card = record.getJSONArray("sources").getJSONObject(0);
        card.remove("documentNumber");
        card.put("documentNumberStatus", "unnumbered");
        JSONObject link = record.getJSONObject("entry").getJSONArray("sourceRefs").getJSONObject(0);
        link.put("contentHash", PublicationDigest.digest(card));
        link.put("validity", JSONObject.of("mode", "unknown"));
        JSONArray citations = JSONObject.parseObject(SpecialtySearchProjection.project(record, 1).toJSONString())
                .getJSONArray("citations");
        JSONObject query = JSONObject.of("sourceMatchMode", "strict", "sourceRef", "ref-card@1.0.0", "clause", "8.2.2", "sourceRole", "primary");
        var result = SpecialtySourceFilter.from(query).matching(citations, period("2026-01-01", "2027-01-01"));
        Assertions.assertEquals("unnumbered", result.getJSONObject(0).get("documentNumberStatus"));
        Assertions.assertFalse(result.getJSONObject(0).containsKey("documentNumber"));
        query.put("date", "2026-03-01");
        Assertions.assertTrue(SpecialtySourceFilter.from(query).matching(citations, period("2026-01-01", "2027-01-01")).isEmpty());
    }

    private static JSONObject unnumberedRecord() {
        JSONObject record = scopedRecord();
        JSONObject card = record.getJSONArray("sources").getJSONObject(1);
        card.remove("documentNumber");
        card.put("documentNumberStatus", "unnumbered");
        String hash = PublicationDigest.digest(card);
        JSONArray links = record.getJSONObject("entry").getJSONArray("sourceRefs");
        for (int i = 1; i <= 2; i++) {
            JSONObject link = links.getJSONObject(i);
            link.put("contentHash", hash);
            link.put("validity", period("2026-04-01", "2026-08-01"));
        }
        record.put("contentHash", PublicationDigest.digest(record.getJSONObject("entry")));
        return record;
    }

    @Test void datedUnnumberedCardDefaultsToPrimaryAndAllowsExplicitTransition() {
        JSONArray citations = JSONObject.parseObject(SpecialtySearchProjection.project(unnumberedRecord(), 1)
                .toJSONString()).getJSONArray("citations");
        var query = JSONObject.of("sourceMatchMode", "strict", "sourceRef", "edition@1.0.0");
        Assertions.assertEquals(2, SpecialtySourceFilter.from(query).matching(citations, period("2026-01-01", "2027-01-01")).size());
        query.put("date", "2026-05-10");
        JSONArray matched = SpecialtySourceFilter.from(query).matching(citations, period("2026-01-01", "2027-01-01"));
        Assertions.assertEquals(1, matched.size());
        Assertions.assertEquals("next", matched.getJSONObject(0).get("anchor"));
        Assertions.assertEquals("primary", matched.getJSONObject(0).get("role"));
        query.put("sourceRef", "edition@1.0.0#switch");
        Assertions.assertTrue(SpecialtySourceFilter.from(query).matching(citations, period("2026-01-01", "2027-01-01")).isEmpty());
        query.remove("date");
        query.put("dateFrom", "2026-05-01");
        query.put("dateTo", "2026-05-15");
        Assertions.assertTrue(SpecialtySourceFilter.from(query).matching(citations, period("2026-01-01", "2027-01-01")).isEmpty());
        query.put("sourceRole", "transition");
        JSONObject transition = SpecialtySourceFilter.from(query).matching(citations, period("2026-01-01", "2027-01-01")).getJSONObject(0);
        Assertions.assertEquals("switch", transition.get("anchor"));
        Assertions.assertEquals("transition", transition.get("role"));
    }

    static final class Catalog implements SpecialtySearchCatalog {
        String uuid;
        View latest;
        @Override public View view() { return latest; }
        @Override public Map<String, JSONObject> tags(long seq, Set<String> keys) { return VOCAB; }
        void ready(long seq, long semantic) { latest = new View(INDEX, uuid, seq, null, semantic, seq); }
    }

    @Test void queriesInclusiveDateRangesWithTheProjectedVersionIntervals() {
        long first = LocalDate.parse("2026-03-01").toEpochDay();
        long last = LocalDate.parse("2026-03-31").toEpochDay();
        for (JSONObject bounds : List.of(JSONObject.of("gte", first, "lte", last),
                JSONObject.of("gte", first), JSONObject.of("lte", last))) {
            JSONObject input = new JSONObject();
            if (bounds.containsKey("gte")) input.put("dateFrom", "2026-03-01");
            if (bounds.containsKey("lte")) input.put("dateTo", "2026-03-31");
            bounds.put("relation", "INTERSECTS");
            JSONArray expected = JSONArray.of(JSONObject.of("range", JSONObject.of("validityDays", bounds)));
            Assertions.assertEquals(expected, SpecialtySearchQuery.query(input).getJSONObject("bool").getJSONArray("filter"));
        }
        for (JSONObject invalid : List.of(JSONObject.of("history", true), JSONObject.of("misspelled", true), JSONObject.of("dateTo", "2026-02-30"),
                JSONObject.of("dateFrom", "2026-03-02", "dateTo", "2026-03-01"),
                JSONObject.of("date", "2026-03-01", "dateFrom", "2026-03-01"))) {
            Assertions.assertThrows(ObjectException.class, () -> SpecialtySearchQuery.query(invalid));
        }
    }

    @Test @EnabledIfEnvironmentVariable(named = "LOCODE_TEST_SPECIALTY_ES_PORT", matches = "[0-9]+")
    void isolatedEsSearchesPaginatesCountsAndFencesWithdrawals() throws Exception {
        int port = Integer.parseInt(System.getenv("LOCODE_TEST_SPECIALTY_ES_PORT"));
        try (RestClient client = RestClient.builder(new HttpHost("127.0.0.1", port)).build()) {
            SpecialtySearchEngine es = new SpecialtySearchEngine(client);
            Assertions.assertEquals("specialty-shadow", es.request("GET", "/", null).getString("cluster_name"));
            // Create succeeds only on a new physical index. Never reuse existing data in a test.
            es.create(INDEX, 1, 0);
            try {
                es.switchAlias(null, INDEX);
                es.bulk(INDEX, 1, Map.of("water", SpecialtySearchProjection.project(
                        record("water", "1.0.0", "原版供水材料", JSONObject.of("mode", "reference")), 1)));
                var docs = Map.of("water", marchHead("water"), "office", marchHead("office"));
                es.bulk(INDEX, 2, docs);
                es.refresh(INDEX);
                Catalog catalog = new Catalog();
                catalog.uuid = es.generationId(INDEX);
                catalog.ready(2, 2);
                SpecialtySearchManagerImpl search = new SpecialtySearchManagerImpl(catalog, es);
                JSONObject one = search.search(JSONObject.of("query", "许可", "limit", 1));
                Assertions.assertEquals(2, one.getIntValue("total"));
                JSONObject two = search.search(JSONObject.of("query", "许可", "limit", 1, "cursor", one.getString("nextCursor")));
                Assertions.assertFalse(two.containsKey("nextCursor"));
                Assertions.assertNotEquals(firstRef(one), firstRef(two));
                Assertions.assertFalse(one.toJSONString().contains("可用正文"));
                Assertions.assertEquals(2, search.search(JSONObject.of("query", "PAY.WATER_METER")).getIntValue("total"));
                Assertions.assertEquals(2, search.search(JSONObject.of("documentNumber", "GB/T44890-2024", "clause", "8.2.2")).getIntValue("total"));
                Assertions.assertEquals(2, search.search(JSONObject.of("query", "许")).getIntValue("total"));
                JSONObject question = search.search(JSONObject.of("query", "申请取水许可时如何办理手续"));
                Assertions.assertEquals(2, question.getIntValue("total"));
                Assertions.assertTrue(question.getJSONArray("items").getJSONObject(0).getJSONArray("matchReasons").contains("relatedTerms"));
                Assertions.assertEquals(2, search.search(JSONObject.of("date", "2026-03-02", "query", "三月", "industry", "政务服务")).getIntValue("total"));
                Assertions.assertEquals(0, search.search(JSONObject.of("date", "2026-03-02", "query", "原版")).getIntValue("total"));
                Assertions.assertEquals(2, search.search(JSONObject.of("dateFrom", "2026-03-01", "dateTo", "2026-03-31")).getIntValue("total"));
                Assertions.assertEquals(2, search.search(JSONObject.of("dateFrom", "2026-03-31", "dateTo", "2026-04-01")).getIntValue("total"));
                Assertions.assertEquals(0, search.search(JSONObject.of("dateFrom", "2026-04-01")).getIntValue("total"));
                Assertions.assertEquals(0, search.search(JSONObject.of("dateTo", "2026-02-28")).getIntValue("total"));
                Assertions.assertEquals(2, search.facets().getJSONArray("industry").getJSONObject(0).getIntValue("count"));
                Assertions.assertEquals(0, search.search(JSONObject.of("documentNumber", "GB/T 44890-2024",
                        "sourceMatchMode", "strict", "date", "2026-03-31")).getIntValue("total"));
                catalog.latest = new SpecialtySearchCatalog.View(INDEX, catalog.uuid, 2, 3L, 3, 3);
                Assertions.assertThrows(ObjectException.class, () -> search.search(JSONObject.of("query", "许可", "cursor", one.getString("nextCursor"))));
                Assertions.assertThrows(ObjectException.class, search::facets);
                es.bulk(INDEX, 3, Collections.singletonMap("water", null));
                es.bulk(INDEX, 3, Collections.singletonMap("water", null));
                es.refresh(INDEX);
                catalog.ready(3, 3);
                Assertions.assertEquals(1, search.search(new JSONObject()).getIntValue("total"));
                Assertions.assertEquals(1, es.request("GET", "/" + INDEX + "/_count", null).getLongValue("count"));
                Assertions.assertEquals(1, search.facets().getJSONArray("industry").getJSONObject(0).getIntValue("count"));
                Assertions.assertThrows(java.io.IOException.class, () -> es.bulk(INDEX, 2, docs));
                catalog.uuid = "different-generated-index";
                catalog.ready(3, 3);
                Assertions.assertThrows(ObjectException.class, search::facets);
                Assertions.assertThrows(ObjectException.class, () -> search.search(new JSONObject()));
            } finally {
                es.request("DELETE", "/" + INDEX, null);
            }
        }
    }

    @Test @EnabledIfEnvironmentVariable(named = "LOCODE_TEST_SPECIALTY_ES_PORT", matches = "[0-9]+")
    void isolatedEsReturnsOnlyQualifyingEvidenceFromTheConfirmedProjection() throws Exception {
        int port = Integer.parseInt(System.getenv("LOCODE_TEST_SPECIALTY_ES_PORT"));
        try (RestClient client = RestClient.builder(new HttpHost("127.0.0.1", port)).build()) {
            SpecialtySearchEngine es = new SpecialtySearchEngine(client);
            Assertions.assertEquals("specialty-shadow", es.request("GET", "/", null).getString("cluster_name"));
            es.create(INDEX, 1, 0);
            try {
                es.switchAlias(null, INDEX);
                es.bulk(INDEX, 1, Map.of("scoped", SpecialtySearchProjection.project(scopedRecord(), 1)));
                es.refresh(INDEX);
                Catalog catalog = new Catalog();
                catalog.uuid = es.generationId(INDEX);
                catalog.ready(1, 1);
                SpecialtySearchManagerImpl search = new SpecialtySearchManagerImpl(catalog, es);
                var query = JSONObject.of("sourceMatchMode", "strict", "documentNumber", "公告乙", "clause", "第3条", "sourceRole", "transition",
                        "sourceSubject", "乙类项目", "sourceRef", "edition@1.0.0", "date", "2026-05-10");
                JSONObject item = search.search(query).getJSONArray("items").getJSONObject(0);
                JSONArray evidence = item.getJSONArray("matchedSourceRefs");
                Assertions.assertEquals(1, evidence.size());
                Assertions.assertEquals("switch", evidence.getJSONObject(0).get("anchor"));
                Assertions.assertEquals("乙类项目切换", evidence.getJSONObject(0).get("claim"));
                Assertions.assertEquals(JSONArray.of("/applicability"), evidence.getJSONObject(0).get("supports"));
                query.put("clause", "第4条");
                Assertions.assertEquals(0, search.search(query).getIntValue("total"));
                query.remove("clause");
                query.remove("sourceRole");
                Assertions.assertEquals(0, search.search(query).getIntValue("total"));
                Assertions.assertFalse(search.search(JSONObject.of("date", "2026-12-01"))
                        .getJSONArray("items").getJSONObject(0).containsKey("matchedSourceRefs"));
                Assertions.assertEquals(2, search.search(JSONObject.of("documentNumber", "公告乙"))
                        .getJSONArray("items").getJSONObject(0).getJSONArray("matchedSourceRefs").size());
                es.bulk(INDEX, 2, Map.of("scoped", SpecialtySearchProjection.project(unnumberedRecord(), 2)));
                es.refresh(INDEX);
                catalog.ready(2, 2);
                var unnumbered = JSONObject.of("sourceMatchMode", "strict", "sourceRef", "edition@1.0.0", "dateFrom", "2026-05-01");
                var hits = search.search(unnumbered).getJSONArray("items").getJSONObject(0).getJSONArray("matchedSourceRefs");
                Assertions.assertEquals(1, hits.size());
                Assertions.assertEquals("next", hits.getJSONObject(0).get("anchor"));
                unnumbered.put("sourceRef", "edition@1.0.0#switch");
                Assertions.assertEquals(0, search.search(unnumbered).getIntValue("total"));
                unnumbered.put("sourceRole", "transition");
                hits = search.search(unnumbered).getJSONArray("items").getJSONObject(0).getJSONArray("matchedSourceRefs");
                Assertions.assertEquals("switch", hits.getJSONObject(0).get("anchor"));
                Assertions.assertEquals(catalog.uuid, es.installedUuid(INDEX));
            } finally {
                es.request("DELETE", "/" + INDEX, null);
            }
        }
    }

    @Test @EnabledIfEnvironmentVariable(named = "LOCODE_TEST_SPECIALTY_ES_PORT", matches = "[0-9]+")
    void discoveryReturnsOneEntryWithIndividualEditionAndTemporalReasons() throws Exception {
        int port = Integer.parseInt(System.getenv("LOCODE_TEST_SPECIALTY_ES_PORT"));
        try (RestClient client = RestClient.builder(new HttpHost("127.0.0.1", port)).build()) {
            SpecialtySearchEngine es = new SpecialtySearchEngine(client);
            Assertions.assertEquals("specialty-shadow", es.request("GET", "/", null).getString("cluster_name"));
            es.create(INDEX, 1, 0);
            try {
                es.switchAlias(null, INDEX);
                JSONObject current = scopedRecord();
                JSONObject successor = current.getJSONArray("sources").getJSONObject(1);
                successor.put("sourceKind", "standard");
                successor.put("documentNumber", "GB/T 44890-2028");
                for (int i = 1; i <= 2; i++) {
                    current.getJSONObject("entry").getJSONArray("sourceRefs").getJSONObject(i)
                            .put("contentHash", PublicationDigest.digest(successor));
                }
                JSONObject prior = record("legacy", "1.0.0", "分期验收", period("2025-01-01", "2026-01-01"));
                JSONObject legacy = SpecialtySearchProjection.project(prior, 1);
                es.bulk(INDEX, 2, Map.of("scoped", SpecialtySearchProjection.project(current, 2), "legacy", legacy));
                es.refresh(INDEX);
                Catalog catalog = new Catalog();
                catalog.uuid = es.generationId(INDEX);
                catalog.ready(2, 2);
                SpecialtySearchManagerImpl search = new SpecialtySearchManagerImpl(catalog, es);
                var query = JSONObject.of("documentNumber", "GB/T 44890-2024", "date", "2026-03-16");
                var page = search.search(query);
                Assertions.assertEquals(2, page.getIntValue("total"));
                var first = page.getJSONArray("items").getJSONObject(0);
                Assertions.assertEquals("scoped@1.0.0", first.get("ref"));
                Assertions.assertEquals("applicable", first.get("sourceMatch"));
                JSONArray matched = first.getJSONArray("matchedSourceRefs");
                Assertions.assertEquals(3, matched.size());
                Assertions.assertEquals("applicable", matched.getJSONObject(0).get("match"));
                var transition = matched.getJSONObject(1);
                Assertions.assertEquals("GB/T 44890-2028", transition.get("documentNumber"));
                Assertions.assertEquals("related", transition.get("match"));
                Assertions.assertTrue(transition.getJSONArray("reasons").containsAll(List.of(
                        "different-edition", "supporting-role", "source-period-mismatch")));
                var old = page.getJSONArray("items").getJSONObject(1).getJSONArray("matchedSourceRefs").getJSONObject(0);
                Assertions.assertTrue(old.getJSONArray("reasons").containsAll(List.of("unverified-role",
                        "unverified-period", "entry-period-mismatch")));
                Assertions.assertFalse(old.containsKey("validity"));
                Assertions.assertEquals("2026-01-01", old.getJSONObject("entryValidity").get("until"));
                query.put("sourceMatchMode", "strict");
                Assertions.assertEquals(1, search.search(query).getIntValue("total"));
                JSONObject words = JSONObject.of("query", "分期验收", "date", "2026-03-16");
                JSONArray results = search.search(words).getJSONArray("items");
                Assertions.assertEquals(2, results.size());
                Assertions.assertEquals("in-period", results.getJSONObject(0).get("entryDateMatch"));
                Assertions.assertEquals("out-of-period", results.getJSONObject(1).get("entryDateMatch"));
                Assertions.assertFalse(results.getJSONObject(0).containsKey("sourceMatch"));
                Assertions.assertFalse(results.getJSONObject(1).containsKey("matchedSourceRefs"));
                words.put("sourceMatchMode", "strict");
                Assertions.assertEquals(1, search.search(words).getIntValue("total"));
                JSONObject named = JSONObject.of("query", "GB/T 44890-2024", "date", "2026-03-16");
                Assertions.assertEquals(2, search.search(named).getIntValue("total"));
                JSONObject families = search.search(JSONObject.of("query", "ＧＢ／Ｔ 44890"));
                JSONArray familyRows = families.getJSONArray("items");
                Assertions.assertEquals(2, familyRows.size());
                for (JSONObject row : familyRows.toList(JSONObject.class)) {
                    Assertions.assertEquals("related", row.get("sourceMatch"));
                    for (JSONObject citation : row.getJSONArray("matchedSourceRefs").toList(JSONObject.class)) {
                        Assertions.assertTrue(citation.getJSONArray("reasons").contains("edition-unspecified"));
                    }
                }
                Assertions.assertEquals(0, search.search(JSONObject.of("query", "GB 44890")).getIntValue("total"));
                JSONObject weak = record("weaker", "1.0.0", "其他分期验收记录", JSONObject.of("mode", "reference"));
                es.bulk(INDEX, 3, Map.of("weaker", SpecialtySearchProjection.project(weak, 3)));
                es.refresh(INDEX);
                catalog.ready(3, 3);
                JSONObject historicTitle = search.search(JSONObject.of("query", "分期验收", "date", "2000-01-01"));
                JSONArray ranked = historicTitle.getJSONArray("items");
                Assertions.assertEquals(3, ranked.size());
                Assertions.assertEquals("分期验收", ranked.getJSONObject(0).getJSONObject("entry").get("title"));
                Assertions.assertEquals("out-of-period", ranked.getJSONObject(0).get("entryDateMatch"));
                Assertions.assertEquals("weaker@1.0.0", ranked.getJSONObject(2).get("ref"));
            } finally {
                es.request("DELETE", "/" + INDEX, null);
            }
        }
    }

    @Test @EnabledIfEnvironmentVariable(named = "LOCODE_TEST_SPECIALTY_ES_PORT", matches = "[0-9]+")
    void refusesTheOldMappingAndReleasesItsPitDuringCutover() throws Exception {
        int port = Integer.parseInt(System.getenv("LOCODE_TEST_SPECIALTY_ES_PORT"));
        try (RestClient client = RestClient.builder(new HttpHost("127.0.0.1", port)).build()) {
            SpecialtySearchEngine es = new SpecialtySearchEngine(client);
            Assertions.assertEquals("specialty-shadow", es.request("GET", "/", null).getString("cluster_name"));
            es.request("PUT", "/" + INDEX, JSONObject.of("mappings", JSONObject.of("dynamic", "strict")));
            try {
                es.switchAlias(null, INDEX);
                String uuid = es.installedUuid(INDEX);
                Assertions.assertThrows(java.io.IOException.class, () -> es.openPit(INDEX, uuid));
                var stats = es.request("GET", "/" + INDEX + "/_stats/search", null);
                Assertions.assertEquals(0, stats.getJSONObject("indices").getJSONObject(INDEX)
                        .getJSONObject("total").getJSONObject("search").getLongValue("open_contexts"));
            } finally {
                es.request("DELETE", "/" + INDEX, null);
            }
        }
    }

    static String firstRef(JSONObject result) { return result.getJSONArray("items").getJSONObject(0).getString("ref"); }
}
