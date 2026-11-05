package net.locode.platform.ontology;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.ontology.dao.OntologyDefineDao;
import net.locode.platform.ontology.dao.OntologyDependencyDao;
import net.locode.platform.ontology.po.OntologyDefine;
import net.locode.platform.ontology.service.OntologyAccess;
import net.locode.platform.ontology.service.OntologyDraftStore;
import net.locode.platform.ontology.service.impl.OntologyManagerImpl;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Real DAO text/CLOB conversion and publication; all tables are isolated in-memory fixtures. */
class OntologyJsonJdbcRoundTripTest {
    private static final String SOURCE = "return '中文 \\\\ \"值\"';\r\nreturn null;\r\n";

    @ParameterizedTest
    @ValueSource(strings = {"LONGTEXT", "CLOB"})
    void publishedDefinitionRoundTripsAsAnObjectWithNullsAndSourceUnchanged(String columnType) {
        try (Database database = new Database(columnType)) {
            OntologyDefine first = publication(1, definition());
            database.definitions.saveDefine(first);
            String stored = database.jdbc.queryForObject(
                    "select DEFINITION_JSON from F_ONTOLOGY_DEFINE where ONTOLOGY_ID = ? and VERSION = 1",
                    String.class, first.getOntologyId());
            Assertions.assertInstanceOf(JSONObject.class, JSON.parse(stored));
            assertDefinition(JSON.parseObject(stored));

            OntologyDefine loaded = database.definitions.getLatestPublished(first.getOntologyId());
            Assertions.assertEquals(first.getDefinitionJson(), loaded.getDefinitionJson());
            assertDefinition(loaded.getDefinitionJson());
            JSONObject serialized = JSON.parseObject(JSON.toJSONString(loaded));
            Assertions.assertInstanceOf(JSONObject.class, serialized.get("definitionJson"));
            assertDefinition(serialized.getJSONObject("definitionJson"));
            List<OntologyDefine> exported = database.definitions.listObjectsByProperties(Map.of("applicationId", "app"));
            Assertions.assertEquals(1, exported.size());
            assertDefinition(exported.get(0).getDefinitionJson());

            JSONObject changed = definition();
            changed.put("displayName", "第二版");
            database.definitions.saveDefine(publication(2, changed));
            Assertions.assertEquals(2, database.definitions.getLatestPublished(first.getOntologyId()).getVersion());
            Assertions.assertEquals(changed, database.definitions.listLatestPublishedByScope("app", "module")
                    .get(0).getDefinitionJson());
            Assertions.assertEquals(first.getDefinitionJson(), database.definitions.listVersions(first.getOntologyId())
                    .get(1).getDefinitionJson());
            Assertions.assertEquals(stored, database.jdbc.queryForObject(
                    "select DEFINITION_JSON from F_ONTOLOGY_DEFINE where ONTOLOGY_ID = ? and VERSION = 1",
                    String.class, first.getOntologyId()), "Saving another version does not rewrite the frozen definition");
        }
    }

    @Test
    void publishingObjectDefinitionsStillRebuildsTheDependencyIndex() {
        try (Database database = new Database("LONGTEXT")) {
            JSONObject model = definition();
            String original = JSON.toJSONString(model, JSONWriter.Feature.WriteMapNullValue);
            OntologyAccess access = Mockito.mock(OntologyAccess.class);
            ApplicationInfo app = new ApplicationInfo(); app.setApplicationId("app"); app.setTopUnit("tenant");
            Mockito.when(access.requireModule("app", "module", true)).thenReturn(app);
            Mockito.when(access.currentUser()).thenReturn("publisher");
            OntologyDraftStore drafts = Mockito.mock(OntologyDraftStore.class);
            Mockito.when(drafts.getDraftDocuments("app", "module")).thenReturn(Map.of("", model));
            Mockito.when(drafts.getRevisions("app", "module")).thenReturn(JSONObject.of("", 1));
            Mockito.when(drafts.getDefaultDraft("app", "module")).thenReturn(model);
            Mockito.when(drafts.getDefaultDraftId("app", "module")).thenReturn("draft");
            ApplicationDocument document = new ApplicationDocument(); document.setDocContent(original);
            Mockito.when(drafts.lockDraft("app", "module", null)).thenReturn(document);
            OntologyManagerImpl manager = new OntologyManagerImpl();
            ReflectionTestUtils.setField(manager, "access", access);
            ReflectionTestUtils.setField(manager, "draftStore", drafts);
            ReflectionTestUtils.setField(manager, "ontologyDefineDao", database.definitions);
            ReflectionTestUtils.setField(manager, "dependencyDao", database.dependencies);
            TransactionTemplate tx = new TransactionTemplate(new DataSourceTransactionManager(database.source));

            OntologyDefine first = tx.execute(status -> manager.publishOntology("app", "module", "publisher"));
            Assertions.assertNotNull(first);
            Assertions.assertEquals(1, first.getVersion());
            Assertions.assertEquals(1, database.dependencies.listByTarget(first.getOntologyId(), 1, "table", "table-1").size());
            Assertions.assertEquals(original, JSON.toJSONString(model, JSONWriter.Feature.WriteMapNullValue));
            assertDefinition(database.definitions.getLatestPublished(first.getOntologyId()).getDefinitionJson());

            model.getJSONArray("objects").getJSONObject(0).getJSONObject("key").getJSONObject("source")
                    .put("tableId", "table-2");
            OntologyDefine second = tx.execute(status -> manager.publishOntology("app", "module", "publisher"));
            Assertions.assertNotNull(second);
            Assertions.assertEquals(first.getOntologyId(), second.getOntologyId());
            Assertions.assertEquals(2, second.getVersion());
            Assertions.assertTrue(database.dependencies.listByTarget(first.getOntologyId(), 1, "table", "table-1").isEmpty());
            var rows = database.dependencies.listByTarget(second.getOntologyId(), 2, "table", "table-2");
            Assertions.assertEquals(1, rows.size());
            Assertions.assertEquals("declared", rows.get(0).getVerificationState());
            Assertions.assertEquals("source-v1", rows.get(0).getRequiredVersion());
            Assertions.assertEquals(1, database.jdbc.queryForObject("select count(*) from F_ONTOLOGY_DEPENDENCY", Integer.class));
            Assertions.assertEquals(2, database.definitions.listVersions(first.getOntologyId()).size());
        }
    }

    private static OntologyDefine publication(int version, JSONObject body) {
        OntologyDefine value = new OntologyDefine();
        value.setOntologyId("ontology"); value.setVersion(version); value.setTopUnit("tenant");
        value.setApplicationId("app"); value.setModuleId("module");
        value.setPublishState(OntologyDefine.PUBLISH_STATE_PUBLISHED);
        value.setDefinitionJson(body);
        return value;
    }

    private static JSONObject definition() {
        return JSONObject.of("ontologyId", "orders", "displayName", "中文定义", "version", JSONObject.of("number", 1),
                "objects", JSONArray.of(JSONObject.of("id", "order", "key", JSONObject.of("source",
                        JSONObject.of("kind", "table", "tableId", "table-1", "version", "source-v1")))),
                "extension", JSONObject.of("nullable", null, "ordered", JSONArray.of("第二", null, "第一"), "source", SOURCE));
    }

    private static void assertDefinition(JSONObject body) {
        JSONObject extension = body.getJSONObject("extension");
        Assertions.assertTrue(extension.containsKey("nullable"));
        Assertions.assertNull(extension.get("nullable"));
        Assertions.assertEquals(JSONArray.of("第二", null, "第一"), extension.getJSONArray("ordered"));
        Assertions.assertEquals(SOURCE, extension.getString("source"));
    }

    private static final class Database implements AutoCloseable {
        private final SingleConnectionDataSource source;
        private final JdbcTemplate jdbc;
        private final OntologyDefineDao definitions = new OntologyDefineDao();
        private final OntologyDependencyDao dependencies = new OntologyDependencyDao();

        private Database(String columnType) {
            source = new SingleConnectionDataSource("jdbc:h2:mem:ontology_json_" + UUID.randomUUID()
                    + ";MODE=MySQL", "sa", "", true);
            jdbc = new JdbcTemplate(source);
            jdbc.execute("create table F_ONTOLOGY_DEFINE (ONTOLOGY_ID varchar(64), VERSION int, TOP_UNIT varchar(32),"
                    + " APPLICATION_ID varchar(32), MODULE_ID varchar(32), PUBLISH_STATE varchar(16), DEFINITION_JSON " + columnType
                    + ", DEPENDENCY_HASH varchar(64), SOURCE_DRAFT_ID varchar(32), PUBLISHED_BY varchar(32), PUBLISH_TIME timestamp,"
                    + " primary key (ONTOLOGY_ID, VERSION))");
            jdbc.execute("create table F_ONTOLOGY_DEPENDENCY (ONTOLOGY_ID varchar(64), VERSION int, FROM_TYPE varchar(16),"
                    + " FROM_ID varchar(192), TO_TYPE varchar(16), TO_ID varchar(192), DEPENDENCY_KIND varchar(24),"
                    + " REQUIRED_VERSION varchar(64), VERIFICATION_STATE varchar(16),"
                    + " primary key (ONTOLOGY_ID, VERSION, FROM_TYPE, FROM_ID, TO_TYPE, TO_ID, DEPENDENCY_KIND))");
            definitions.setDataSource(source);
            dependencies.setDataSource(source);
        }

        @Override
        public void close() {
            source.destroy();
        }
    }
}
