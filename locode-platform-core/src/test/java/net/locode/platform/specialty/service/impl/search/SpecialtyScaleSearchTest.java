package net.locode.platform.specialty.service.impl.search;

import com.alibaba.fastjson2.JSONObject;
import org.elasticsearch.client.ResponseException;
import org.elasticsearch.client.RestClient;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;

import net.locode.platform.specialty.service.SpecialtySearchCatalog;

import org.apache.http.HttpHost;

import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@EnabledIfEnvironmentVariable(named = "LOCODE_TEST_SPECIALTY_ES_PORT", matches = "[0-9]+")
class SpecialtyScaleSearchTest {
    interface Exercise { void execute(SpecialtySearchEngine es, String index) throws Exception; }

    static void isolated(int generation, Exercise run) throws Exception {
        int port = Integer.parseInt(System.getenv("LOCODE_TEST_SPECIALTY_ES_PORT"));
        try (RestClient client = RestClient.builder(new HttpHost("127.0.0.1", port)).build()) {
            var engine = new SpecialtySearchEngine(client);
            Assertions.assertEquals("specialty-shadow", engine.request("GET", "/", null).getString("cluster_name"));
            var absent = Assertions.assertThrows(ResponseException.class, () -> engine.request("GET", "/_alias/" + SpecialtySearchEngine.ALIAS, null));
            Assertions.assertEquals(404, absent.getResponse().getStatusLine().getStatusCode());
            String index = String.format(Locale.ROOT, SpecialtySearchEngine.ALIAS + "-v%03d", generation);
            engine.create(index, 1, 0);
            try {
                engine.switchAlias(null, index);
                run.execute(engine, index);
            } finally {
                engine.request("DELETE", "/" + index, null);
            }
        }
    }

    static SpecialtySearchManagerImpl manager(SpecialtySearchEngine es, String physical, long seq, Map<String, JSONObject> vocab) throws java.io.IOException {
        String uuid = es.generationId(physical);
        return new SpecialtySearchManagerImpl(new SpecialtySearchCatalog() {
            @Override public View view() { return new View(physical, uuid, seq, null, seq, seq); }
            @Override public Map<String, JSONObject> tags(long requested, Set<String> keys) { return vocab; }
        }, es);
    }

    @Test @EnabledIfEnvironmentVariable(named = "LOCODE_TEST_SPECIALTY_SCALE", matches = "100000")
    void rebuildsAndPagesBeyondTenThousandAtHundredThousandActiveIds() throws Exception {
        for (int generation : List.of(6, 7)) {
            isolated(generation, (es, index) -> {
                long start = System.nanoTime();
                var rows = new HashMap<String, JSONObject>(250);
                for (int id = 0; id < 100000; id++) {
                    String key = "fixture-" + id;
                    JSONObject entry = SpecialtySearchTest.record(key, "1.0.0", id % 5 == 0 ? "水务计量" : "取水材料", JSONObject.of("mode", "reference"));
                    if (id % 8 == 0) entry.getJSONObject("entry").put("sourceRegion", "浙江省/宁波市");
                    if (id % 20 == 0) {
                        entry = SpecialtySearchTest.record(key, "1.0.1", "修订取水许可", JSONObject.of("mode", "reference"));
                    }
                    rows.put(key, SpecialtySearchProjection.project(entry, id % 20 == 0 ? 2 : 1));
                    if (rows.size() >= 250) {
                        es.bulk(index, 2, rows);
                        rows.clear();
                    }
                }
                es.bulk(index, 2, rows);
                es.refresh(index);
                long built = System.nanoTime();
                var search = manager(es, index, 2, SpecialtySearchTest.VOCAB);
                var facets = search.facets();
                Assertions.assertEquals(100000, facets.getJSONArray("industry").getJSONObject(0).getIntValue("count"));
                Assertions.assertEquals(4, facets.getJSONArray("sourceRegion").size());
                Assertions.assertEquals(100000, es.request("GET", "/" + index + "/_count", null).getIntValue("count"));
                Assertions.assertEquals(100000, search.search(JSONObject.of("date", "2026-11-25", "limit", 1)).getIntValue("total"));
                Assertions.assertEquals(5000, search.search(JSONObject.of("query", "许可", "limit", 1)).getIntValue("total"));
                var unique = new HashSet<String>();
                String cursor = null;
                for (int page = 0; page < 52; page++) {
                    JSONObject q = JSONObject.of("limit", 200);
                    if (cursor != null) q.put("cursor", cursor);
                    JSONObject result = search.search(q);
                    Assertions.assertEquals(100000, result.getIntValue("total"));
                    for (JSONObject item : result.getJSONArray("items").toList(JSONObject.class)) Assertions.assertTrue(unique.add(item.getString("ref")));
                    cursor = result.getString("nextCursor");
                    Assertions.assertNotNull(cursor);
                }
                System.out.printf("Specialty ES scale: generation=%d active=100000 deepPageDistinct=%d buildSeconds=%.1f querySeconds=%.1f%n",
                        generation, unique.size(), (built - start) / 1e9, (System.nanoTime() - built) / 1e9);
            });
        }
    }
}
