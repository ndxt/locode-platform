package net.locode.platform.resource.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.resource.dao.MetaPublishLogDao;
import net.locode.platform.resource.service.TablePublishAttemptManager;
import net.locode.platform.resource.po.TableStruct;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.*;
import java.sql.DriverManager;
import static org.junit.jupiter.api.Assertions.*;

/** Requires a freshly created isolated MySQL; never reads normal application configuration. */
class MetadataLayersMysqlTest {
    @Test void reverseRevertAndPublishPreserveSeparateIdentitiesAndIndexes() throws Exception {
        String url = System.getProperty("locode.metadata.mysqlTestUrl");
        Assumptions.assumeTrue(url != null && url.startsWith("jdbc:mysql://127.0.0.1:") && url.contains("/metadata_refactor?"));
        MetadataLayersH2Test f = new MetadataLayersH2Test(); f.setup();
        f.physical.close();
        f.resource.setServiceUrl(url); f.resource.setUsername("root"); f.resource.setPassword(""); f.resource.setExtProps(new JSONObject());
        f.physical = DriverManager.getConnection(url, "root", "");
        MetaPublishLogDao logs = new MetaPublishLogDao(); logs.setDataSource(f.platform);
        TablePublishAttemptManager attempts = new TablePublishAttemptManager(); MetadataLayersH2Test.inject(attempts, "logs", logs);
        MetadataLayersH2Test.inject(f.design, "attempts", attempts);
        try {
            f.ddl("create table ORDERS (ID bigint primary key, TITLE varchar(80))");
            f.ddl("create index IX_TITLE on ORDERS(TITLE)");
            TableStruct draft = f.draft("ORDERS");
            String before = draft.getMetadataJson().toJSONString();
            var metadata = f.reverse("ORDERS");
            assertNotEquals(draft.getTableId(), metadata.getTableId());
            assertEquals(before, f.drafts.getObjectById(draft.getTableId()).getMetadataJson().toJSONString());
            var revert = f.formal.previewRevert(JSONArray.of(f.ref(draft)), "tester");
            f.formal.revert(revert, "tester");
            draft = f.drafts.getObjectById(draft.getTableId());
            assertEquals("S", f.formal.status(draft));
            draft.getMetadataJson().put("indexes", JSONArray.of(JSONObject.of("indexName", "IX_TITLE_NEW", "indexType", "NORMAL", "indexFields", JSONArray.of("TITLE"))));
            f.drafts.updateObject(draft);
            assertEquals("W", f.formal.status(draft));
            var preview = f.design.previewPublish(draft.getTableId());
            assertEquals(2, preview.getJSONArray("sql").size());
            UserInfo user = new UserInfo(); user.setUserCode("tester");
            var result = f.design.publishReviewed(draft.getTableId(), preview.getString("fingerprint"), user);
            assertEquals(0, result.getCode(), JSONObject.toJSONString(result));
            assertEquals("S", f.formal.status(f.drafts.getObjectById(draft.getTableId())));
            var index = f.baselines.getObjectById(metadata.getTableId()).getBaselineJson().getJSONArray("indexes").getJSONObject(0);
            assertEquals("IX_TITLE_NEW", index.getString("indexName"));
            draft = f.drafts.getObjectById(draft.getTableId());
            draft.getMetadataJson().getJSONObject("orm").put("objectTitle", "TITLE");
            f.drafts.updateObject(draft);
            preview = f.design.previewPublish(draft.getTableId());
            assertTrue(preview.getJSONArray("sql").isEmpty(), preview.toJSONString());
            result = f.design.publishReviewed(draft.getTableId(), preview.getString("fingerprint"), user);
            assertEquals(0, result.getCode(), JSONObject.toJSONString(result));
            assertEquals("TITLE", f.meta.getObjectById(metadata.getTableId()).getObjectTitle());
            f.ddl("create view ORDER_VIEW as select ID from ORDERS");
            TableStruct view = f.draft("ORDER_VIEW"); view.setTableType("V"); f.drafts.updateObject(view);
            f.reverse("ORDER_VIEW"); f.formal.revert(f.formal.previewRevert(JSONArray.of(f.ref(view)), "tester"), "tester");
            view = f.drafts.getObjectById(view.getTableId());
            view.setViewSql("select ID from ORDERS where ID > 0"); f.drafts.updateObject(view);
            assertEquals("W", f.formal.status(view));
            preview = f.design.previewPublish(view.getTableId());
            assertEquals(1, preview.getJSONArray("sql").size());
            result = f.design.publishReviewed(view.getTableId(), preview.getString("fingerprint"), user);
            assertEquals(0, result.getCode(), JSONObject.toJSONString(result));
            view = f.drafts.getObjectById(view.getTableId());
            assertEquals("S", f.formal.status(view));
            assertTrue(f.design.previewPublish(view.getTableId()).getJSONArray("sql").isEmpty());
            f.ddl("create index IX_PART on ORDERS(TITLE(4))");
            final String metaId = metadata.getTableId();
            String baselineHash = f.baselines.getObjectById(metaId).getBaselineHash();
            assertThrows(Exception.class, () -> f.reverse("ORDERS"));
            assertEquals(baselineHash, f.baselines.getObjectById(metaId).getBaselineHash());
        } finally {
            f.ddl("drop view if exists ORDER_VIEW"); f.ddl("drop table if exists ORDERS"); f.close();
        }
    }
}
