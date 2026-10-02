package net.locode.platform.resource.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.resource.po.TableStruct;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;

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
        try {
            f.ddl("create table ORDERS (ID bigint primary key, TITLE varchar(80))");
            f.ddl("create index IX_TITLE on ORDERS(TITLE)");
            TableStruct draft = f.draft("ORDERS");
            String before = draft.getMetadataJson().toJSONString();
            var metadata = f.reverse("ORDERS");
            assertNotEquals(draft.getTableId(), metadata.getTableId());
            assertEquals(before, f.drafts.getObjectById(draft.getTableId()).getMetadataJson().toJSONString());
            var revert = f.batch.previewRevert(JSONArray.of(f.ref(draft)), "tester");
            f.batch.revert(revert, "tester");
            draft = f.drafts.getObjectById(draft.getTableId());
            assertEquals("S", f.batch.status(draft));
            draft.getMetadataJson().put("indexes", JSONArray.of(JSONObject.of("indexName", "IX_TITLE_NEW", "indexType", "NORMAL", "indexFields", JSONArray.of("TITLE"))));
            f.drafts.updateObject(draft);
            assertEquals("W", f.batch.status(draft));
            var preview = f.design.previewPublish(draft.getTableId());
            // 索引发布只增不删：改名即新增一条 create index，不隐式删除旧索引。
            assertEquals(1, preview.getJSONArray("sql").size());
            assertTrue(preview.getJSONArray("sql").get(0).toString().toLowerCase().contains("ix_title_new"),
                    preview.toJSONString());
            UserInfo user = new UserInfo(); user.setUserCode("tester");
            var result = f.design.publishReviewed(draft.getTableId(), preview.getString("fingerprint"), java.util.Map.of(), user);
            assertEquals(0, result.getCode(), JSONObject.toJSONString(result));
            assertEquals("S", f.batch.status(f.drafts.getObjectById(draft.getTableId())));
            // 只增不删：发布后新旧索引并存，按名断言存在，不依赖采集顺序。
            var indexes = f.batch.captureTable(f.resource.getServiceId(), "ORDERS").getJSONArray("indexes");
            assertTrue(indexes.stream().anyMatch(i -> "IX_TITLE_NEW".equals(((com.alibaba.fastjson2.JSONObject) i).getString("indexName"))));
            draft = f.drafts.getObjectById(draft.getTableId());
            draft.getMetadataJson().getJSONObject("orm").put("objectTitle", "TITLE");
            f.drafts.updateObject(draft);
            preview = f.design.previewPublish(draft.getTableId());
            assertTrue(preview.getJSONArray("sql").isEmpty(), preview.toJSONString());
            result = f.design.publishReviewed(draft.getTableId(), preview.getString("fingerprint"), java.util.Map.of(), user);
            assertEquals(0, result.getCode(), JSONObject.toJSONString(result));
            assertEquals("TITLE", f.meta.getObjectById(metadata.getTableId()).getObjectTitle());
            f.ddl("create view ORDER_VIEW as select ID from ORDERS");
            TableStruct view = f.draft("ORDER_VIEW"); view.setTableType("V"); f.drafts.updateObject(view);
            f.reverse("ORDER_VIEW"); f.batch.revert(f.batch.previewRevert(JSONArray.of(f.ref(view)), "tester"), "tester");
            view = f.drafts.getObjectById(view.getTableId());
            view.setViewSql("select ID from ORDERS where ID > 0"); f.drafts.updateObject(view);
            assertEquals("W", f.batch.status(view));
            preview = f.design.previewPublish(view.getTableId());
            assertEquals(1, preview.getJSONArray("sql").size());
            result = f.design.publishReviewed(view.getTableId(), preview.getString("fingerprint"), java.util.Map.of(), user);
            assertEquals(0, result.getCode(), JSONObject.toJSONString(result));
            view = f.drafts.getObjectById(view.getTableId());
            assertEquals("S", f.batch.status(view));
            assertTrue(f.design.previewPublish(view.getTableId()).getJSONArray("sql").isEmpty());
            f.ddl("create index IX_PART on ORDERS(TITLE(4))");
            // 反向工程只按 JdbcMetadata 采集列，不再因前缀索引 fail-close 中止；
            // 平台未声明的前缀索引在"只增不删"语义下不影响待发布判据，状态仍为一致。
            f.reverse("ORDERS");
            TableStruct published = f.drafts.getTableByName(f.resource.getServiceId(), "ORDERS");
            assertEquals("S", f.batch.status(f.drafts.getObjectById(published.getTableId())));
            // 物理表被删：反向工程标记待重建（元数据保留），再次发布按新建重建。
            f.ddl("drop view if exists ORDER_VIEW");
            f.ddl("drop table ORDERS");
            assertEquals("W", f.batch.status(f.drafts.getObjectById(published.getTableId())));
            f.reverse("ORDERS");
            assertEquals("W", f.meta.getMetaTableByName(f.resource.getServiceId(), "ORDERS").getTableState());
            assertEquals("N", f.batch.status(f.drafts.getObjectById(published.getTableId())));
            preview = f.design.previewPublish(published.getTableId());
            assertTrue(preview.getJSONArray("sql").get(0).toString().toLowerCase().contains("create table"), preview.toJSONString());
            result = f.design.publishReviewed(published.getTableId(), preview.getString("fingerprint"), java.util.Map.of(), user);
            assertEquals(0, result.getCode(), JSONObject.toJSONString(result));
            assertEquals("S", f.meta.getMetaTableByName(f.resource.getServiceId(), "ORDERS").getTableState());
            assertEquals("S", f.batch.status(f.drafts.getObjectById(published.getTableId())));
        } finally {
            f.ddl("drop view if exists ORDER_VIEW"); f.ddl("drop table if exists ORDERS"); f.close();
        }
    }
}
