package net.locode.platform.dde.dao;

import co.elastic.clients.elasticsearch.ElasticsearchClient;
import co.elastic.clients.elasticsearch.core.SearchRequest;
import co.elastic.clients.elasticsearch.core.SearchResponse;
import co.elastic.clients.elasticsearch.core.search.Hit;
import co.elastic.clients.json.JsonData;
import com.alibaba.fastjson2.JSONObject;
import com.centit.search.service.Impl.ESSearcher;
import com.centit.search.service.IndexerSearcherFactory;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.dde.po.CallApiLog;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.MockedStatic;
import org.mockito.Mockito;

import java.util.Date;
import java.util.List;

class CallApiLogEfficiencyTest {
    @Test
    @SuppressWarnings("unchecked")
    void responseTimeStatisticsReadIntegerDurationAndIncludeZeroMillis() throws Exception {
        ApplicationProperties properties = new ApplicationProperties();
        ESSearcher searcher = Mockito.mock(ESSearcher.class);
        ElasticsearchClient client = Mockito.mock(ElasticsearchClient.class);
        Mockito.when(searcher.fetchClient()).thenReturn(client);
        SearchResponse<JsonData> response = Mockito.mock(SearchResponse.class, Mockito.RETURNS_DEEP_STUBS);
        Mockito.when(response.hits().hits()).thenReturn(List.of(
                hit("zero", "{\"runDuringTime\":0,\"successPieces\":1,\"errorPieces\":0}"),
                hit("failed", "{\"runDuringTime\":1200,\"successPieces\":0,\"errorPieces\":1}"),
                hit("missing", "{\"successPieces\":1,\"errorPieces\":0}")));
        Mockito.when(client.search(Mockito.any(SearchRequest.class), Mockito.eq(JsonData.class))).thenReturn(response);
        EsCallApiLogStore dao;
        try (MockedStatic<IndexerSearcherFactory> factory = Mockito.mockStatic(IndexerSearcherFactory.class)) {
            factory.when(() -> IndexerSearcherFactory.obtainSearcher(properties.getElasticSearch(), CallApiLog.class))
                    .thenReturn(searcher);
            dao = new EsCallApiLogStore(properties);
        }

        JSONObject result = dao.statApiEfficiency("api-1", new Date(0), new Date(1000));

        Assertions.assertEquals(600.0, result.getDoubleValue("avgResponseTime"));
        Assertions.assertEquals(2, result.getLongValue("totalCount"));
        Assertions.assertEquals(2.0 / 3, result.getDoubleValue("successRate"));
        ArgumentCaptor<SearchRequest> query = ArgumentCaptor.forClass(SearchRequest.class);
        Mockito.verify(client).search(query.capture(), Mockito.eq(JsonData.class));
        Assertions.assertEquals(List.of("runDuringTime", "successPieces", "errorPieces"),
                query.getValue().source().filter().includes());
    }

    private Hit<JsonData> hit(String id, String source) {
        return Hit.of(hit -> hit.index("call_api_logs").id(id).source(JsonData.fromJson(source)));
    }
}
