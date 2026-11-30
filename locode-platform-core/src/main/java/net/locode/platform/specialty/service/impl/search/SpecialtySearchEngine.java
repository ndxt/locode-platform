package net.locode.platform.specialty.service.impl.search;

import co.elastic.clients.elasticsearch.ElasticsearchClient;
import co.elastic.clients.transport.rest_client.RestClientTransport;
import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.search.service.ElasticsearchClientFactory;
import org.elasticsearch.client.Request;
import org.elasticsearch.client.RestClient;

import jakarta.annotation.PreDestroy;

import net.locode.platform.config.ApplicationProperties;

import org.apache.http.entity.ContentType;
import org.apache.http.entity.StringEntity;
import org.apache.http.util.EntityUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.Set;
import java.util.function.Consumer;
import java.util.regex.Pattern;

/** ES 7.17 operations dedicated to the specialty namespace, using the shared platform connection configuration. */
@Component
public class SpecialtySearchEngine implements AutoCloseable {
    public static final String ALIAS = "locode-specialty";
    private static final Pattern PHYSICAL = Pattern.compile(Pattern.quote(ALIAS) + "-v(?!000)[0-9]{3}");
    private static final int BULK_BYTES = 5 * 1024 * 1024;
    private final RestClient client;
    private final ElasticsearchClient owner;

    @Autowired
    public SpecialtySearchEngine(ApplicationProperties properties) {
        owner = ElasticsearchClientFactory.createClient(properties.getElasticSearch());
        client = ((RestClientTransport) owner._transport()).restClient();
    }

    SpecialtySearchEngine(RestClient client) {
        this.client = client;
        this.owner = null;
    }

    static void physical(String name) {
        if (name == null || !PHYSICAL.matcher(name).matches()) throw new IllegalArgumentException("specialty index");
    }

    @Override @PreDestroy
    public void close() {
        if (owner != null) ElasticsearchClientFactory.closeClient(owner);
    }

    JSONObject request(String method, String endpoint, JSONObject payload) throws IOException {
        return JSON.parseObject(EntityUtils.toByteArray(client.performRequest(request(method, endpoint, payload == null ? null : payload.toJSONString(), "application/json")).getEntity()));
    }

    private static Request request(String method, String endpoint, String data, String contentType) {
        Request request = new Request(method, endpoint);
        if (data != null) request.setEntity(new StringEntity(data, ContentType.create(contentType, StandardCharsets.UTF_8)));
        return request;
    }

    public void create(String index, int shards, int replicas) throws IOException {
        physical(index);
        if (shards <= 0 || replicas < 0) throw new IllegalArgumentException("shards/replicas");
        try (InputStream source = SpecialtySearchEngine.class.getResourceAsStream("/specialty/elasticsearch-index.json")) {
            if (source == null) throw new IOException("missing specialty mapping");
            JSONObject mapping = JSON.parseObject(source.readAllBytes());
            mapping.getJSONObject("settings").put("number_of_shards", shards);
            mapping.getJSONObject("settings").put("number_of_replicas", replicas);
            if (!request("PUT", "/" + index, mapping).getBooleanValue("acknowledged")) throw new IOException("create index unacknowledged");
        }
    }

    /** Bind progress to this immutable ES index UUID. A deleted/recreated index must be rebuilt and reverified. */
    String generationId(String index) throws IOException {
        physical(index);
        var metadata = request("GET", "/" + index, null).getJSONObject(index);
        if (metadata == null) throw new IOException("unavailable specialty generation");
        var mappings = metadata.getJSONObject("mappings");
        try (InputStream stream = SpecialtySearchEngine.class.getResourceAsStream("/specialty/elasticsearch-index.json")) {
            if (stream == null) throw new IOException("missing specialty mapping");
            var definition = JSON.parseObject(stream.readAllBytes());
            var expected = definition.getJSONObject("mappings");
            var indexSettings = metadata.getJSONObject("settings").getJSONObject("index");
            if (!"strict".equals(mappings.get("dynamic")) ||
                    (mappings.containsKey("_source") && !mappings.getJSONObject("_source").getBooleanValue("enabled")) ||
                    !definition.getJSONObject("settings").getJSONObject("analysis").equals(indexSettings.getJSONObject("analysis")) ||
                    !expected.getJSONObject("properties").equals(mappings.getJSONObject("properties"))) {
                throw new IOException("specialty mapping mismatch");
            }
        }
        return uuid(metadata);
    }

    /** Retirement needs the physical identity even when its mapping belongs to a superseded generation. */
    String installedUuid(String index) throws IOException {
        physical(index);
        return uuid(request("GET", "/" + index + "/_settings/index.uuid", null).getJSONObject(index));
    }

    private static String uuid(JSONObject metadata) throws IOException {
        if (metadata == null) throw new IOException("unavailable specialty generation");
        String uuid = metadata.getJSONObject("settings").getJSONObject("index").getString("uuid");
        if (uuid == null || uuid.isBlank()) throw new IOException("missing specialty index uuid");
        return uuid;
    }

    /** The operator supplies the expected old index. An alias read at a mismatched generation fails closed. */
    public void switchAlias(String oldIndex, String newIndex) throws IOException {
        physical(newIndex);
        JSONArray actions = new JSONArray();
        if (oldIndex != null) {
            physical(oldIndex);
            actions.add(JSONObject.of("remove", JSONObject.of("index", oldIndex, "alias", ALIAS, "must_exist", true)));
        }
        actions.add(JSONObject.of("add", JSONObject.of("index", newIndex, "alias", ALIAS)));
        if (!request("POST", "/_aliases", JSONObject.of("actions", actions)).getBooleanValue("acknowledged")) throw new IOException("switch alias unacknowledged");
    }

    static void complete(JSONObject response) throws IOException {
        JSONObject shards = response.getJSONObject("_shards");
        if (shards == null || !shards.containsKey("total") || !shards.containsKey("successful") ||
                !shards.containsKey("failed") || shards.getIntValue("total") != shards.getIntValue("successful") ||
                shards.getIntValue("failed") != 0 || response.getBooleanValue("timed_out")) throw new IOException("partial ES result");
    }

    public void refresh(String index) throws IOException {
        physical(index);
        complete(request("POST", "/" + index + "/_refresh", null));
    }

    /** A null value deletes the withdrawn entry. Replaying the same confirmed sequence is idempotent. */
    public void bulk(String index, long sequence, Map<String, JSONObject> entries) throws IOException {
        physical(index);
        StringBuilder bulk = new StringBuilder();
        int size = 0;
        for (var item : entries.entrySet()) {
            JSONObject document = item.getValue();
            JSONObject metadata = JSONObject.of("_id", item.getKey(), "version", sequence, "version_type", "external_gte");
            String action = JSONObject.of(document == null ? "delete" : "index", metadata).toJSONString();
            String payload = action + "\n" + (document == null ? "" : document.toJSONString() + "\n");
            int bytes = payload.getBytes(StandardCharsets.UTF_8).length;
            if (size > 0 && size + bytes > BULK_BYTES) {
                flush(index, bulk.toString());
                bulk.setLength(0);
                size = 0;
            }
            bulk.append(payload);
            size += bytes;
        }
        if (size > 0) flush(index, bulk.toString());
    }

    private void flush(String index, String payload) throws IOException {
        JSONObject response = JSON.parseObject(EntityUtils.toByteArray(client.performRequest(
                request("POST", "/" + index + "/_bulk", payload, "application/x-ndjson")).getEntity()));
        if (Boolean.FALSE.equals(response.get("errors"))) return;
        if (!Boolean.TRUE.equals(response.get("errors")) || response.getJSONArray("items") == null)
            throw new IOException("incomplete specialty bulk");
        for (JSONObject item : response.getJSONArray("items").toList(JSONObject.class)) {
            boolean deleting = item.containsKey("delete");
            JSONObject result = item.getJSONObject(deleting ? "delete" : "index");
            if (result == null || result.containsKey("error") || result.getInteger("status") == null)
                throw new IOException("incomplete specialty bulk");
            int status = result.getIntValue("status");
            if (status / 100 != 2 && !(deleting && status == 404 && "not_found".equals(result.getString("result"))))
                throw new IOException("incomplete specialty bulk");
        }
    }

    String openPit(String expected, String expectedUuid) throws IOException {
        physical(expected);
        JSONObject alias = request("GET", "/_alias/" + ALIAS, null);
        if (alias.size() != 1 || !alias.containsKey(expected)) throw new IOException("alias generation changed");
        // Pin the resolved physical index; a simultaneous alias swap cannot open a PIT on the next generation.
        String pit = physicalPit(expected, "75s");
        // The control row can outlive an accidental same-name recreation on the ES cluster.
        try {
            if (!generationId(expected).equals(expectedUuid)) throw new IOException("unexpected index UUID");
            return pit;
        } catch (IOException | RuntimeException failure) {
            // Requests reaching a generation with the old mapping during cutover must release their PIT too.
            try {
                request("DELETE", "/_pit", JSONObject.of("id", pit));
            } catch (IOException cleanup) {
                failure.addSuppressed(cleanup);
            }
            throw failure;
        }
    }

    private String physicalPit(String index, String duration) throws IOException {
        physical(index);
        JSONObject response = request("POST", "/" + index + "/_pit?keep_alive=" + duration, null);
        if (response.containsKey("_shards")) complete(response);
        String pit = response.getString("id");
        if (pit == null || pit.isBlank()) throw new IOException("missing PIT");
        return pit;
    }

    /** Stable tag membership of current entries; a restarted batch also includes its own changed IDs. */
    void visitTagMembers(String index, Set<String> keys, Consumer<String> visitor) throws IOException {
        if (keys.isEmpty()) return;
        String pit = physicalPit(index, "10m");
        try {
            JSONArray after = null;
            JSONObject query = JSONObject.of("bool", JSONObject.of("minimum_should_match", 1, "should", JSONArray.of(
                    JSONObject.of("terms", JSONObject.of("industryKeys", keys)), JSONObject.of("terms", JSONObject.of("businessKeys", keys)))));
            while (true) {
                JSONObject payload = JSONObject.of("size", 500, "query", query, "sort", JSONArray.of("_shard_doc"),
                        "_source", false, "track_total_hits", false);
                if (after != null) payload.put("search_after", after);
                JSONObject result = search(pit, payload, "10m");
                if (result.containsKey("pit_id")) pit = result.getString("pit_id");
                JSONArray hits = result.getJSONObject("hits").getJSONArray("hits");
                for (JSONObject hit : hits.toList(JSONObject.class)) visitor.accept(hit.getString("_id"));
                if (hits.size() < 500) break;
                after = hits.getJSONObject(hits.size() - 1).getJSONArray("sort");
            }
        } finally {
            request("DELETE", "/_pit", JSONObject.of("id", pit));
        }
    }

    JSONObject search(String pit, JSONObject payload) throws IOException {
        return search(pit, payload, "75s");
    }

    private JSONObject search(String pit, JSONObject payload, String duration) throws IOException {
        payload.put("pit", JSONObject.of("id", pit, "keep_alive", duration));
        JSONObject result = request("POST", "/_search?allow_partial_search_results=false", payload);
        complete(result);
        return result;
    }
}
