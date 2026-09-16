package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dto.WorkspaceSyncOperation;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersion;
import net.locode.platform.application.service.ArtifactModuleResolver;
import net.locode.platform.application.utils.WorkspaceArchive;
import net.locode.platform.application.utils.WorkspaceArtifactCodec;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.dde.service.impl.OptApiInfoManagerImpl;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.file.service.impl.FileManagerImpl;
import net.locode.platform.file.service.impl.SystemFileStore;
import net.locode.platform.page.service.impl.PageDefineManagerImpl;
import net.locode.platform.resource.dao.TableStructDao;
import net.locode.platform.workflow.service.impl.FlowDefineImpl;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.transaction.support.TransactionTemplate;

import java.lang.reflect.Field;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** 显式指定私有连接文件才执行；只写专用 test 库的会话临时表，关闭连接即清理。 */
class WorkspaceMysqlRoundTripTest {
    @TempDir Path root;
    private SingleConnectionDataSource dataSource;
    private JdbcTemplate jdbc;
    private TransactionTemplate transaction;
    private final List<Object> beans = new ArrayList<>();
    private ApplicationVersionManagerImpl versions;
    private WorkspaceVersionArtifacts artifacts;
    private WorkspaceSyncManagerImpl sync;
    private ApplicationDocumentManagerImpl documents;
    private GitRepoManagerImpl git;
    private FileManager files;

    private Connection connect(JSONObject config) throws Exception {
        return DriverManager.getConnection("jdbc:mysql://" + config.getString("host") + ":" + config.getIntValue("port")
            + "/" + config.getString("database") + "?useSSL=false&serverTimezone=UTC&connectTimeout=30000&socketTimeout=60000&allowMultiQueries=true",
            config.getString("user"), config.getString("password"));
    }

    @BeforeEach
    void setup() throws Exception {
        String file = System.getProperty("locode.archive.connections");
        Assumptions.assumeTrue(file != null, "需要显式提供测试连接配置路径");
        JSONObject config = JSON.parseObject(Files.readString(Path.of(file)));
        Assertions.assertEquals("test", config.getJSONObject("test").getString("database"));
        Connection connection = connect(config.getJSONObject("test"));
        dataSource = new SingleConnectionDataSource(connection, true);
        jdbc = new JdbcTemplate(dataSource);
        // 可复用私有目录中的结构快照，避免 VPN 下反复读取几十张表定义。
        Path schemaFile = Path.of(file).resolveSibling("archive-test-schema.json");
        JSONArray definitions = Files.exists(schemaFile) ? JSON.parseArray(Files.readString(schemaFile)) : new JSONArray();
        if (definitions.isEmpty()) try (Connection source = connect(config.getJSONObject("dev")); Statement select = source.createStatement()) {
            source.setReadOnly(true);
            List<String> tables = new ArrayList<>();
            try (ResultSet rows = select.executeQuery("SHOW TABLES")) {
                while (rows.next()) if (rows.getString(1).toLowerCase(Locale.ROOT).startsWith("f_")) tables.add(rows.getString(1));
            }
            for (String table : tables) {
                try (ResultSet rows = select.executeQuery("SHOW CREATE TABLE `" + table + "`")) {
                    rows.next(); definitions.add(rows.getString(2));
                }
            }
        }
        if (!Files.exists(schemaFile)) Files.writeString(schemaFile, definitions.toJSONString());
        jdbc.execute(definitions.stream().map(value -> ((String) value).replaceFirst("CREATE TABLE", "CREATE TEMPORARY TABLE")).collect(java.util.stream.Collectors.joining(";\n")));
        System.out.println("MySQL temporary schema ready");
        // 在临时表中应用本次文件组织设计的列变更。
        // SHOW COLUMNS 返回多列，下面统一用元数据检查新增字段。
        ensureColumn("f_application_document", "is_deleted", "char(1) default 'F'");
        ensureColumn("f_application_document", "creator", "varchar(32)");
        ensureColumn("f_application_document", "create_time", "datetime");
        jdbc.execute("ALTER TABLE f_application_document MODIFY MODULE_ID varchar(32) NULL");
        ensureColumn("f_role_power", "power_type", "char(1) default 'A'");
        transaction = new TransactionTemplate(new DataSourceTransactionManager(dataSource));
        ApplicationProperties properties = new ApplicationProperties();
        ApplicationProperties.AppConfig appConfig = new ApplicationProperties.AppConfig();
        appConfig.setRepoDir(root.resolve("repos").toString());
        appConfig.setFileDir(root.resolve("storage").toString());
        properties.setApp(appConfig);
        git = new GitRepoManagerImpl(properties);
        versions = new ApplicationVersionManagerImpl(); artifacts = new WorkspaceVersionArtifacts();
        sync = new WorkspaceSyncManagerImpl(); documents = new ApplicationDocumentManagerImpl();
        files = new FileManagerImpl();
        beans.addAll(List.of(versions, artifacts, sync, documents, git, properties, files, new SystemFileStore(properties),
            new ExchangeManagerImpl(), new ArtifactModuleResolver(), new PageDefineManagerImpl(),
            new OptApiInfoManagerImpl(), new FlowDefineImpl()));
        for (int i = 0; i < beans.size(); i++) wire(beans.get(i));
        for (String app : List.of("source", "target")) {
            jdbc.update("INSERT INTO f_application_info(APPLICATION_ID,APP_NAME,TOP_UNIT,APP_TYPE) VALUES (?,?,?,?)", app, app, "tenant", "A");
            jdbc.update("INSERT INTO f_module_info(MODULE_ID,APPLICATION_ID,MODULE_NAME,MODULE_TYPE) VALUES (?,?,?,?)", app + "_common", app, "通用", "C");
            documents.saveSingletonDocument(app, "workspace", JSONObject.of("fileTree", JSONObject.of("version", 1,
                "applicationId", app, "nodes", new JSONArray(), "tombstones", new JSONArray()),
                "workspaceSync", JSONObject.of("mode", "v2", "revision", "0")).toJSONString(), "tester");
        }
    }

    private void ensureColumn(String table, String field, String type) {
        boolean exists = jdbc.queryForList("SHOW COLUMNS FROM " + table).stream().anyMatch(row -> field.equalsIgnoreCase((String) row.get("Field")));
        if (!exists) jdbc.execute("ALTER TABLE " + table + " ADD " + field + " " + type);
    }

    private void wire(Object bean) throws Exception {
        for (Class<?> type = bean.getClass(); type != null; type = type.getSuperclass()) for (Field field : type.getDeclaredFields()) {
            if (!field.isAnnotationPresent(Autowired.class)) continue;
            Object value = beans.stream().filter(field.getType()::isInstance).findFirst().orElse(null);
            if (value == null && BaseDaoImpl.class.isAssignableFrom(field.getType())) {
                BaseDaoImpl<?, ?> dao = (BaseDaoImpl<?, ?>) field.getType().getConstructor().newInstance();
                dao.setDataSource(dataSource); beans.add(dao); value = dao;
            }
            if (value != null) { field.setAccessible(true); field.set(bean, value); }
        }
    }

    @AfterEach
    void close() { if (dataSource != null) dataSource.destroy(); }

    private WorkspaceArchive.Prepared seed() {
        List<WorkspaceArchive.Artifact> contents = new ArrayList<>();
        contents.add(WorkspaceArtifactCodec.encode("page", JSONObject.of("pageId", "page", "pageName", "页面", "moduleId", "source_common",
            "applicationId", "source", "pageDefinition", JSONObject.of("body", JSONObject.of("component", "Container", "optApiId", "api")), "dataStructure", new JSONObject())));
        contents.add(WorkspaceArtifactCodec.encode("api", JSONObject.of("optApiId", "api", "optName", "接口", "applicationId", "source",
            "moduleId", "source_common", "dataOptDescJson", JSONObject.of("nodes", new JSONArray(), "edges", new JSONArray()))));
        contents.add(WorkspaceArtifactCodec.encode("flow", JSONObject.of("flowCode", "flow", "flowName", "流程", "applicationId", "source",
            "moduleId", "source_common", "flowVersion", 0, "flowJsonDesc", new JSONObject())));
        contents.add(WorkspaceArtifactCodec.encode("md", JSONObject.of("docId", "0123456789abcdef0123456789abcdef", "docType", "requirement", "docName", "需求", "moduleId", "source_common", "applicationId", "source", "docContent", "api 原样正文")));
        contents.add(WorkspaceArtifactCodec.encode("db", JSONObject.of("docId", "abcdef0123456789abcdef0123456789", "docType", "tableDesign", "docName", "表设计", "applicationId", "source",
            "docContent", JSONObject.of("tables", JSONArray.of(JSONObject.of("info", JSONObject.of("tableId", "parent")))).toJSONString())));
        JSONArray nodes = new JSONArray();
        for (WorkspaceArchive.Artifact content : contents) nodes.add(JSONObject.of("id", "node-" + content.remoteId(), "type", "file",
            "remoteId", content.remoteId(), "fileType", content.fileType(), "docType", content.docType(), "name", content.name(), "createdAt", 1, "updatedAt", 1));
        return WorkspaceArchive.prepare("source", JSONObject.of("version", 1, "applicationId", "source", "nodes", nodes), contents, Map.of(), false);
    }

    private <T> T tx(java.util.concurrent.Callable<T> action) {
        return transaction.execute(status -> { try { return action.call(); } catch (Exception e) { throw new RuntimeException(e); } });
    }

    @Test
    void mainEntryCrossApplicationRepeatImportAndRollbackUseRealMysql() throws Exception {
        tx(() -> { var plan = artifacts.plan("source", seed()); plan.mappings().put("module", Map.of("source_common", "source_common")); artifacts.commit(plan, "tester", false); return null; });
        for (String app : List.of("source", "target")) {
            jdbc.update("INSERT INTO f_data_service(service_id,top_unit,service_type) VALUES (?,?,?)", app + "-service", "tenant", "D");
            jdbc.update("INSERT INTO f_application_resources(APPLICATION_ID,resource_id,resource_type,top_unit,ASSOCIATION_TYPE,allot_user) VALUES (?,?,?,?,?,?)", app, app + "-service", "1", "tenant", "R", "tester");
        }
        ExchangeManagerImpl exchange = (ExchangeManagerImpl) beans.stream().filter(ExchangeManagerImpl.class::isInstance).findFirst().orElseThrow();
        for (String id : List.of("parent", "child")) {
            JSONObject table = JSONObject.of("tableId", id, "serviceId", "source-service", "tableName", "roundtrip_" + id, "tableType", "T", "objectTitle", "title", "accessType", "R",
                "columns", JSONArray.of(JSONObject.of("columnName", "id", "fieldType", "S", "columnLength", 32, "columnOrder", 7, "lazyFetch", true, "referenceType", "1", "referenceData", "catalog")));
            if (id.equals("parent")) table.put("relations", JSONArray.of(JSONObject.of("relationId", "relation", "parentTableId", "parent", "childTableId", "child", "relationName", "children", "relationDetail", JSONObject.of("id", "parent_id"))));
            tx(() -> exchange.importTableStruct("tenant", "source", table, "tester"));
        }
        ApplicationVersion version = new ApplicationVersion(); version.setApplicationId("source"); version.setVersionLabel("v1"); version.setCreator("tester");
        byte[] attachment = "真实附件内容\nworkspace 往返".getBytes(java.nio.charset.StandardCharsets.UTF_8);
        var file = new net.locode.platform.file.po.FileInfo();
        file.setFileName("说明.txt"); file.setFileCatalog("A"); file.setLibraryId("source");
        file.setApplicationId("source"); file.setTopUnit("tenant"); file.setFileOwner("tester");
        String sourceFile = tx(() -> files.saveFile(file, new java.io.ByteArrayInputStream(attachment)));
        tx(() -> versions.createVersionFromDraft(version));
        Assertions.assertNotNull(version.getBackupFilePath());
        try (var backup = files.loadFileStream("tenant", version.getBackupFilePath())) {
            Assertions.assertTrue(backup.readAllBytes().length > attachment.length);
        }
        ApplicationInfo target = ((ApplicationInfoDao) beans.stream().filter(ApplicationInfoDao.class::isInstance).findFirst().orElseThrow()).getObjectById("target");
        Path packageRoot = Files.createDirectory(root.resolve("source-package"));
        git.exportCommit(((ApplicationInfoDao) beans.stream().filter(ApplicationInfoDao.class::isInstance).findFirst().orElseThrow()).getObjectById("source"), version.getGitCommitId(), packageRoot);
        git.createVersionCommit(target, packageRoot, "import source");
        tx(() -> { versions.importVersionToDraft("target", null, JSONArray.of(JSONObject.of("oldResourceId", "source-service", "newResourceId", "target-service")), "tester"); return null; });
        JSONObject first = sync.getSnapshot("target").getJSONObject("fileTree");
        JSONObject ids = first.getJSONObject("archiveSources");
        String targetFile = ids.getJSONObject("file").getString(sourceFile);
        Assertions.assertNotEquals(sourceFile, targetFile);
        try (var input = files.loadFileStream("tenant", targetFile)) {
            Assertions.assertArrayEquals(attachment, input.readAllBytes());
        }
        String targetPage = ids.getJSONObject("page").getString("page");
        String targetApi = ids.getJSONObject("api").getString("api");
        Assertions.assertNotEquals("page", targetPage);
        Assertions.assertEquals("target_common", jdbc.queryForObject("SELECT MODULE_ID FROM f_page_draft WHERE PAGE_ID=?", String.class, targetPage));
        Assertions.assertTrue(documents.listApplicationDocuments("target").stream().allMatch(doc -> doc.getDocContent() == null));
        Assertions.assertTrue(documents.listApplicationDocumentsWithContent("target").stream().anyMatch(doc -> "api 原样正文".equals(doc.getDocContent())));
        Assertions.assertTrue(jdbc.queryForObject("SELECT PAGE_DEFINITION FROM f_page_draft WHERE PAGE_ID=?", String.class, targetPage).contains(targetApi));
        Assertions.assertEquals("target_common", jdbc.queryForObject("SELECT MODULE_ID FROM f_opt_api_draft WHERE OPT_API_ID=?", String.class, targetApi));
        tx(() -> { versions.importVersionToDraft("target", null, JSONArray.of(JSONObject.of("oldResourceId", "source-service", "newResourceId", "target-service")), "tester"); return null; });
        Assertions.assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM f_file_info WHERE library_id='target'", Integer.class));
        Assertions.assertEquals(ids, sync.getSnapshot("target").getJSONObject("fileTree").getJSONObject("archiveSources"));
        Assertions.assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM f_page_draft WHERE APPLICATION_ID='target'", Integer.class));
        ApplicationVersion second = new ApplicationVersion(); second.setApplicationId("target"); second.setVersionLabel("v2"); second.setCreator("tester");
        tx(() -> versions.createVersionFromDraft(second));
        WorkspaceArchive.Prepared exported = WorkspaceArchive.read(Path.of(git.buildLocalRepoPath(target)));
        Assertions.assertEquals(5, exported.index().getJSONArray("artifacts").size());
        String parentId = ids.getJSONObject("table").getString("parent");
        String childId = ids.getJSONObject("table").getString("child");
        JSONObject table = JSON.parseObject(Files.readString(Path.of(git.buildLocalRepoPath(target), "tableStructs", parentId + ".json")));
        Assertions.assertEquals("target-service", table.getString("serviceId"));
        Assertions.assertEquals("title", table.getString("objectTitle"));
        Assertions.assertEquals(1, table.getJSONArray("columns").size());
        Assertions.assertTrue(table.getJSONArray("columns").getJSONObject(0).getBooleanValue("lazyFetch"));
        Assertions.assertEquals(7, table.getJSONArray("columns").getJSONObject(0).getIntValue("columnOrder"));
        JSONObject relation = table.getJSONArray("relations").getJSONObject(0);
        Assertions.assertEquals(parentId, relation.getString("parentTableId"));
        Assertions.assertEquals(childId, relation.getString("childTableId"));
        Assertions.assertNotEquals("relation", relation.getString("relationId"));
        Assertions.assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM f_meta_table", Integer.class), "草稿导入不发布物理表元数据");
        var metaTables = (net.locode.platform.resource.dao.MetaTableDao) beans.stream()
            .filter(net.locode.platform.resource.dao.MetaTableDao.class::isInstance).findFirst().orElseThrow();
        var tableDrafts = (TableStructDao) beans.stream().filter(TableStructDao.class::isInstance).findFirst().orElseThrow();
        var parent = tableDrafts.getObjectById(parentId).toTableInfo(com.centit.support.database.utils.DBType.MySql);
        var child = tableDrafts.getObjectById(childId).toTableInfo(com.centit.support.database.utils.DBType.MySql);
        var metaColumns = new net.locode.platform.resource.dao.MetaColumnDao();
        metaColumns.setDataSource(dataSource);
        tx(() -> {
            metaTables.saveNewObject(parent);
            metaTables.saveNewObject(child);
            for (var column : parent.getColumns()) metaColumns.saveNewObject(column);
            for (var column : child.getColumns()) metaColumns.saveNewObject(column);
            parent.getColumns().get(0).setReferenceData("updated catalog");
            metaTables.updateOrmConfigField(parent);
            metaTables.updateOrmConfigField(child);
            return null;
        });
        Assertions.assertEquals("title", metaTables.getObjectById(parentId).getObjectTitle());
        Assertions.assertEquals("updated catalog", metaTables.getMetaTableWithColumnsById(parentId).getColumns().get(0).getReferenceData());
        Assertions.assertEquals(childId, jdbc.queryForObject("SELECT CHILD_TABLE_ID FROM f_meta_relation WHERE PARENT_TABLE_ID=?", String.class, parentId));
        parent.setRelations(new ArrayList<>());
        tx(() -> { metaTables.updateOrmConfigField(parent); return null; });
        Assertions.assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM f_meta_relation WHERE PARENT_TABLE_ID=?", Integer.class, parentId));
        String before = documents.getDocumentContent("target", null, "workspace", null);
        Assertions.assertThrows(RuntimeException.class, () -> tx(() -> {
            var plan = artifacts.plan("target", exported); artifacts.commit(plan, "tester", false); throw new IllegalStateException("force rollback");
        }));
        Assertions.assertEquals(before, documents.getDocumentContent("target", null, "workspace", null));
        var user = new net.locode.platform.system.po.UserInfo();
        user.setUserCode("tester");
        ApplicationDocument document = new ApplicationDocument();
        document.setApplicationId("target");
        document.setDocType("requirement");
        document.setDocName("REST 文档");
        document.setDocContent("正文");
        ApplicationDocument created = tx(() -> (ApplicationDocument) sync.commitArtifact("target",
                WorkspaceSyncOperation.document("create", document, null), user));
        Assertions.assertEquals("正文", documents.getDocumentContent(created.getDocId()));
        String savedWorkspace = documents.getDocumentContent("target", null, "workspace", null);
        Assertions.assertThrows(RuntimeException.class, () -> tx(() -> {
            sync.commitArtifact("target", WorkspaceSyncOperation.document("delete", created, null), user);
            throw new IllegalStateException("rollback document and directory");
        }));
        Assertions.assertFalse(documents.getDocumentById(created.getDocId()).isDeleted());
        Assertions.assertEquals(savedWorkspace, documents.getDocumentContent("target", null, "workspace", null));
        tx(() -> sync.commitArtifact("target", WorkspaceSyncOperation.document("delete", created, null), user));
        Assertions.assertTrue(documents.getDocumentById(created.getDocId()).isDeleted());
        tx(() -> sync.commitArtifact("target", WorkspaceSyncOperation.document("restore", created, null), user));
        Assertions.assertFalse(documents.getDocumentById(created.getDocId()).isDeleted());
        tx(() -> sync.commitArtifact("target", WorkspaceSyncOperation.document("delete", created, null), user));
        tx(() -> sync.commitArtifact("target", WorkspaceSyncOperation.document("purge", created, null), user));
        Assertions.assertNull(documents.getDocumentById(created.getDocId()));
        JSONArray tombstones = documents.getDocumentJson("target", null, "workspace", null)
                .getJSONObject("fileTree").getJSONArray("tombstones");
        Assertions.assertTrue(tombstones.stream().noneMatch(value -> created.getDocId()
                .equals(((JSONObject) value).getString("remoteId"))));
    }
}
