package net.locode.platform.specialty.service.impl.search;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import org.elasticsearch.client.ResponseException;

import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.specialty.service.SpecialtySearchCatalog;
import net.locode.platform.specialty.service.SpecialtySearchManager;
import net.locode.platform.specialty.service.impl.SpecialtyContent;
import net.locode.platform.specialty.service.impl.SpecialtyCustomerFacet;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
public class SpecialtySearchManagerImpl implements SpecialtySearchManager {
    private static final Logger logger = LoggerFactory.getLogger(SpecialtySearchManagerImpl.class);
    private static final long TTL_MILLIS = 60_000;
    private static final int CURSOR_LIMIT = 4096;
    private final SpecialtySearchCatalog catalog;
    private final SpecialtySearchEngine engine;
    private final Map<UUID, Cursor> cursors = new LinkedHashMap<>();
    private volatile Pit recent;
    private volatile Facets cachedFacets;
    private final Object facetLock = new Object();

    private record Pit(String physical, String uuid, long seq, String id, long expires) {
        Pit renewed(String id) { return new Pit(physical, uuid, seq, id, System.currentTimeMillis() + TTL_MILLIS); }
    }
    private record Cursor(Pit pit, String queryHash, JSONArray sort, long offset) { }
    private record Facets(String physical, String uuid, long seq, String result) { }

    public SpecialtySearchManagerImpl(SpecialtySearchCatalog catalog, SpecialtySearchEngine engine) {
        this.catalog = catalog;
        this.engine = engine;
    }

    private static ObjectException retry() {
        return SpecialtyContent.error(ResponseData.HTTP_SERVICE_UNAVAILABLE, "search_unavailable");
    }

    private static ObjectException restart() {
        return SpecialtyContent.error(ResponseData.ERROR_FIELD_INPUT_CONFLICT, "search_cursor");
    }

    private static void safe(Pit pit, SpecialtySearchCatalog.View view, boolean cursor) {
        if (!pit.physical().equals(view.physical()) || !pit.uuid().equals(view.indexUuid()) || pit.seq() < view.semanticSeq() || pit.seq() > view.appliedSeq()
                || view.appliedSeq() > view.confirmedSeq() || pit.expires() <= System.currentTimeMillis()) {
            throw cursor ? restart() : retry();
        }
    }

    private static boolean reusable(Pit pit, SpecialtySearchCatalog.View view) {
        long now = System.currentTimeMillis();
        return pit != null && pit.physical().equals(view.physical()) && pit.uuid().equals(view.indexUuid()) && pit.seq() >= view.semanticSeq() &&
                pit.seq() <= view.appliedSeq() && pit.expires() > now &&
                (pit.seq() == view.appliedSeq() || view.applyingSeq() != null);
    }

    private Pit snapshot() throws IOException {
        SpecialtySearchCatalog.View view = catalog.view();
        Pit cached = recent;
        if (reusable(cached, view)) return cached;
        synchronized (this) {
            var before = catalog.view();
            if (reusable(recent, before)) return recent;
            if (before.applyingSeq() != null || before.appliedSeq() < before.semanticSeq()) throw retry();
            String id = engine.openPit(before.physical(), before.indexUuid());
            SpecialtySearchCatalog.View after = catalog.view();
            Pit result = new Pit(before.physical(), before.indexUuid(), before.appliedSeq(), id, System.currentTimeMillis() + TTL_MILLIS);
            safe(result, after, false);
            if (after.applyingSeq() != null || after.appliedSeq() != before.appliedSeq()) throw retry();
            recent = result;
            return result;
        }
    }

    private synchronized void observe(Pit opened, String latest) {
        if (latest != null && recent != null && recent.id().equals(opened.id()) && !latest.equals(recent.id())) {
            recent = new Pit(opened.physical(), opened.uuid(), opened.seq(), latest, opened.expires());
        }
    }

    /** Keep the last complete search view usable while an ordinary addition is being projected. */
    void pinBeforeUpdate(String index) throws IOException {
        var view = catalog.view();
        if (index.equals(view.physical()) && view.appliedSeq() >= view.semanticSeq() && view.applyingSeq() == null) snapshot();
    }

    private synchronized Cursor cursor(Object token, String signature) {
        if (!(token instanceof String value) || value.length() != 36) throw restart();
        try {
            Cursor result = cursors.get(UUID.fromString(value));
            if (result == null || !result.queryHash().equals(signature)) throw restart();
            safe(result.pit(), catalog.view(), true);
            return result;
        } catch (IllegalArgumentException invalid) {
            throw restart();
        }
    }

    private synchronized String remember(Cursor cursor) {
        if (cursors.size() >= CURSOR_LIMIT) {
            cursors.entrySet().removeIf(e -> e.getValue().pit().expires() <= System.currentTimeMillis());
            if (cursors.size() >= CURSOR_LIMIT) cursors.remove(cursors.keySet().iterator().next());
        }
        UUID id = UUID.randomUUID();
        cursors.put(id, cursor);
        return id.toString();
    }

    @Override
    public JSONObject search(JSONObject input) {
        int limit = SpecialtySearchQuery.number(input, "limit", 100, 1, 200);
        int offset = SpecialtySearchQuery.number(input, "offset", 0, 0, 9999);
        boolean more = input.containsKey("cursor");
        SpecialtyContent.check(!more || offset == 0, "offset");
        SpecialtyContent.check(offset + limit <= 10_000, "offset");
        SpecialtySourceFilter sources = SpecialtySourceFilter.from(input);
        JSONObject query = SpecialtySearchQuery.query(input, sources);
        String hash = SpecialtySearchProjection.digest(JSONArray.of(query, sources.discovery()).toJSONString());
        try {
            Cursor cursor = more ? cursor(input.get("cursor"), hash) : null;
            Pit pit = cursor == null ? snapshot() : cursor.pit();
            long position = cursor == null ? offset : cursor.offset();
            List<String> fields = new ArrayList<>(SpecialtySearchQuery.SUMMARY_FIELDS);
            if (sources.restrictsCitations()) fields.add("citations");
            if (sources.dated() || sources.restrictsCitations()) fields.add("entryValidity");
            JSONObject payload = JSONObject.of("size", limit, "track_total_hits", true, "query", query,
                    "_source", fields,
                    "sort", JSONArray.of("_score", JSONObject.of("releaseSeq", "desc"), JSONObject.of("entryId", "asc")));
            if (cursor != null) payload.put("search_after", cursor.sort());
            else if (offset != 0) payload.put("from", offset);
            JSONObject response = engine.search(pit.id(), payload);
            observe(pit, response.getString("pit_id"));
            JSONObject hits = response.getJSONObject("hits");
            JSONObject count = hits.getJSONObject("total");
            if (!"eq".equals(count.get("relation"))) throw retry();
            long total = count.getLongValue("value");
            JSONArray rows = hits.getJSONArray("hits");
            Set<String> keys = new HashSet<>();
            for (JSONObject row : rows.toList(JSONObject.class)) {
                JSONObject source = row.getJSONObject("_source");
                for (String dim : List.of("industry", "business")) keys.addAll(source.getJSONArray(dim + "Keys").toList(String.class));
            }
            Map<String, JSONObject> vocabulary = keys.isEmpty() ? Map.of() : catalog.tags(pit.seq(), keys);
            JSONArray items = new JSONArray();
            for (JSONObject hit : rows.toList(JSONObject.class)) items.add(summary(hit, vocabulary, sources));
            JSONObject result = JSONObject.of("items", items, "total", total, "watermark", pit.seq());
            if (!rows.isEmpty() && position + rows.size() < total) {
                JSONArray sort = rows.getJSONObject(rows.size() - 1).getJSONArray("sort");
                if (sort == null || sort.isEmpty()) throw retry();
                String pitId = response.getString("pit_id");
                String next = remember(new Cursor(pit.renewed(pitId == null ? pit.id() : pitId), hash, sort, position + rows.size()));
                result.put("nextCursor", next);
            }
            SpecialtySearchCatalog.View fence = catalog.view();
            safe(pit, fence, more);
            result.put("confirmedSeq", fence.confirmedSeq());
            return result;
        } catch (IOException failure) {
            recent = null;
            if (more && failure instanceof ResponseException response && response.getResponse().getStatusLine().getStatusCode() == 404) throw restart();
            logger.warn("Specialty search failed ({})", failure.getClass().getSimpleName());
            throw retry();
        }
    }

    private static JSONObject summary(JSONObject hit, Map<String, JSONObject> vocabulary, SpecialtySourceFilter sources) {
        JSONObject source = hit.getJSONObject("_source");
        JSONObject entry = new JSONObject();
        for (String key : List.of("entryId", "version", "kind", "title", "summary")) entry.put(key, source.get(key));
        JSONObject tags = new JSONObject();
        JSONArray definitions = new JSONArray();
        for (String dim : List.of("industry", "business")) {
            JSONArray ids = new JSONArray();
            for (String key : source.getJSONArray(dim + "Keys").toList(String.class)) {
                JSONObject tag = vocabulary.get(key);
                if (tag == null || !dim.equals(tag.getString("dimension"))) throw retry();
                ids.add(tag.getString("tagId"));
                definitions.add(JSONObject.of("dimension", dim, "tagId", tag.getString("tagId"), "label", tag.getString("label")));
            }
            tags.put(dim, ids);
        }
        entry.put("tags", tags);
        JSONObject result = JSONObject.of("entry", entry, "ref", entry.getString("entryId") + "@" + entry.getString("version"), "contentHash", source.getString("contentHash"), "tagDefinitions", definitions);
        if (sources.dated() || sources.restrictsCitations()) result.put("entryValidity", source.get("entryValidity"));
        if (sources.dated()) result.put("entryDateMatch", sources.entryDateMatch(source.getJSONObject("entryValidity")));
        if (sources.restrictsCitations()) {
            JSONArray matched = sources.matching(source.getJSONArray("citations"), source.getJSONObject("entryValidity"));
            if (matched.isEmpty()) throw retry();
            result.put("matchedSourceRefs", matched);
            boolean applicable = matched.stream().anyMatch(row -> "applicable".equals(((JSONObject) row).get("match")));
            result.put("sourceMatch", applicable ? "applicable" : "related");
        }
        if (hit.get("matched_queries") != null) result.put("matchReasons", hit.get("matched_queries"));
        return result;
    }

    @Override
    public JSONObject facets() {
        try {
            Pit pit = snapshot();
            JSONObject cached = readFacets(pit);
            if (cached != null) return cached;
            // Concurrent cold requests share one scan. Search pages never wait on these aggregations.
            synchronized (facetLock) {
                pit = snapshot();
                cached = readFacets(pit);
                return cached == null ? aggregate(pit) : cached;
            }
        } catch (IOException failure) {
            recent = null;
            logger.warn("Specialty facet search failed ({})", failure.getClass().getSimpleName());
            throw retry();
        }
    }

    private JSONObject readFacets(Pit pit) {
        Facets cached = cachedFacets;
        if (cached == null || !pit.physical().equals(cached.physical()) || !pit.uuid().equals(cached.uuid()) || pit.seq() != cached.seq()) return null;
        JSONObject result = JSONObject.parseObject(cached.result());
        safe(pit, catalog.view(), false);
        return result;
    }

    private JSONObject aggregate(Pit opened) throws IOException {
        JSONObject result = new JSONObject();
        Map<String, JSONObject> pages = new LinkedHashMap<>();
        for (String dim : SpecialtySearchQuery.FACET_FIELDS.keySet()) {
            pages.put(dim, null);
            result.put(dim, new JSONArray());
        }
        Pit pit = opened;
        while (!pages.isEmpty()) {
            JSONObject aggregations = new JSONObject();
            for (var page : pages.entrySet()) {
                String field = SpecialtySearchQuery.FACET_FIELDS.get(page.getKey());
                JSONObject composite = JSONObject.of("size", 500, "sources", JSONArray.of(
                        JSONObject.of("value", JSONObject.of("terms", JSONObject.of("field", field)))));
                if (page.getValue() != null) composite.put("after", page.getValue());
                aggregations.put(page.getKey(), JSONObject.of("composite", composite));
            }
            JSONObject response = engine.search(pit.id(), JSONObject.of("size", 0, "query",
                    SpecialtySearchQuery.query(new JSONObject()), "aggs", aggregations));
            String latest = response.getString("pit_id");
            pit = pit.renewed(latest == null ? pit.id() : latest);
            var iterator = pages.entrySet().iterator();
            while (iterator.hasNext()) {
                var page = iterator.next();
                String dim = page.getKey();
                JSONObject groups = response.getJSONObject("aggregations").getJSONObject(dim);
                List<JSONObject> buckets = groups.getJSONArray("buckets").toList(JSONObject.class);
                addFacetPage(result.getJSONArray(dim), dim, buckets, pit.seq());
                JSONObject after = groups.getJSONObject("after_key");
                if (buckets.isEmpty() || after == null) iterator.remove();
                else if (after.equals(page.getValue())) throw retry();
                else page.setValue(after);
            }
        }
        Comparator<Object> order = Comparator.comparingLong((Object x) -> ((JSONObject) x).getLongValue("count"))
                .reversed().thenComparing(x -> ((JSONObject) x).getString("value"));
        for (String dim : result.keySet()) result.getJSONArray(dim).sort(order);
        observe(opened, pit.id());
        safe(pit, catalog.view(), false);
        cachedFacets = new Facets(pit.physical(), pit.uuid(), pit.seq(), result.toJSONString());
        return result;
    }

    private void addFacetPage(JSONArray values, String dim, List<JSONObject> buckets, long seq) {
        Map<String, JSONObject> tags = Map.of();
        boolean isTag = dim.equals("industry") || dim.equals("business");
        if (isTag && !buckets.isEmpty()) {
            Set<String> keys = new HashSet<>();
            for (JSONObject bucket : buckets) keys.add(bucket.getJSONObject("key").getString("value"));
            tags = catalog.tags(seq, keys);
        }
        for (JSONObject bucket : buckets) {
            String value = bucket.getJSONObject("key").getString("value");
            String label = value;
            if (isTag) {
                JSONObject tag = tags.get(value);
                if (tag == null || !dim.equals(tag.getString("dimension"))) throw retry();
                value = tag.getString("tagId");
                label = tag.getString("label");
            } else if (dim.equals("sourceRegion")) {
                label = value.replace("/", " · ");
            } else {
                for (SpecialtyCustomerFacet facet : SpecialtyCustomerFacet.values()) {
                    if (dim.equals(facet.filterField())) label = facet.label(value);
                }
            }
            values.add(JSONObject.of("value", value, "label", label, "count", bucket.getLongValue("doc_count")));
        }
    }
}
