package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import jakarta.persistence.Column;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import net.locode.platform.application.dto.ProjectImportBindingIndex.Binding;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.file.dao.FileDownloadAuthDao;
import net.locode.platform.file.dao.FileFolderInfoDao;
import net.locode.platform.file.dao.FileInfoDao;
import net.locode.platform.file.dao.FileLibraryInfoDao;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

class ProjectImportExternalFileVerifierH2Test {
    private SingleConnectionDataSource database; private JdbcTemplate jdbc; private ProjectImportExternalFileVerifier verifier; private ApplicationInfo app;
    @BeforeEach void setup() {
        database = new SingleConnectionDataSource("jdbc:h2:mem:import_files_" + UUID.randomUUID() + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE", "sa", "", true); jdbc = new JdbcTemplate(database); verifier = new ProjectImportExternalFileVerifier();
        inject("files", new FileInfoDao()); inject("folders", new FileFolderInfoDao()); inject("libraries", new FileLibraryInfoDao()); inject("authorizations", new FileDownloadAuthDao());
        jdbc.update("insert into F_FILE_LIBRARY_INFO(LIBRARY_ID,TOP_UNIT,LIBRARY_TYPE) values('lib','tenant','I')");
        jdbc.update("insert into F_FILE_FOLDER_INFO(FOLDER_ID,LIBRARY_ID,READ_POWER) values('folder','lib','A')");
        jdbc.update("insert into F_FILE_INFO(FILE_ID,TOP_UNIT,APPLICATION_ID,LIBRARY_ID,FOLDER_ID,FILE_CATALOG,FILE_STATE,FILE_MD5,FILE_SIZE) values('target','tenant','B','lib','folder','A','N','content-md5',1)");
        app = new ApplicationInfo(); app.setApplicationId("B"); app.setTopUnit("tenant"); app.setProjectIdentity("B".repeat(22));
    }
    @AfterEach void close() { database.destroy(); }
    @Test void staticAttachmentProofExcludesRuntimeFilesOtherTenantsDeletedLibrariesAndWrites() {
        Binding binding = binding(); var proof = verifier.prove(app, null, List.of(binding)).get(binding.source()); Assertions.assertTrue(proof.authorized()); Assertions.assertEquals("R", proof.allowedAccess());
        String digest = proof.contentDigest(); jdbc.update("update F_FILE_INFO set DOWNLOAD_TIMES=100,FILE_OWNER='other' where FILE_ID='target'"); Assertions.assertEquals(digest, verifier.prove(app, null, List.of(binding)).get(binding.source()).contentDigest());
        jdbc.update("update F_FILE_INFO set FILE_CATALOG='C'"); Assertions.assertFalse(verifier.prove(app, null, List.of(binding)).get(binding.source()).authorized());
        jdbc.update("update F_FILE_INFO set FILE_CATALOG='A',TOP_UNIT='other'"); Assertions.assertFalse(verifier.prove(app, null, List.of(binding)).get(binding.source()).authorized());
        jdbc.update("update F_FILE_INFO set TOP_UNIT='tenant'"); jdbc.update("update F_FILE_LIBRARY_INFO set IS_DELETED=true"); Assertions.assertTrue(verifier.prove(app, null, List.of(binding)).get(binding.source()).deleted());
    }
    @Test void workgroupAndUnexpiredUserGrantsUseActualStoredScope() {
        UserInfo user = new UserInfo(); user.setUserCode("developer"); Binding binding = binding(); jdbc.update("update F_FILE_FOLDER_INFO set READ_POWER='W'");
        try (MockedStatic<SecurityMetadata> permissions = Mockito.mockStatic(SecurityMetadata.class)) {
            permissions.when(() -> SecurityMetadata.isTenantUser("tenant", "developer")).thenReturn(true);
            Assertions.assertFalse(verifier.prove(app, user, List.of(binding)).get(binding.source()).authorized());
            permissions.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant", "developer", "B")).thenReturn("member");
            Assertions.assertFalse(verifier.prove(app, user, List.of(binding)).get(binding.source()).authorized());
            permissions.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant", "developer", "lib")).thenReturn("member"); Assertions.assertTrue(verifier.prove(app, user, List.of(binding)).get(binding.source()).authorized());
            permissions.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant", "developer", "lib")).thenReturn(null);
            jdbc.update("insert into F_FILE_DOWNLOAD_AUTH(FILE_ID,USER_CODE,AUTH_TIME) values('target','developer',CURRENT_TIMESTAMP)"); Assertions.assertTrue(verifier.prove(app, user, List.of(binding)).get(binding.source()).authorized());
            permissions.when(() -> SecurityMetadata.isTenantUser("tenant", "developer")).thenReturn(false);
            Assertions.assertFalse(verifier.prove(app, user, List.of(binding)).get(binding.source()).authorized());
            permissions.when(() -> SecurityMetadata.isTenantUser("tenant", "developer")).thenReturn(true);
            jdbc.update("update F_FILE_DOWNLOAD_AUTH set AUTH_TIME=DATEADD('DAY',-31,CURRENT_TIMESTAMP)"); Assertions.assertFalse(verifier.prove(app, user, List.of(binding)).get(binding.source()).authorized());
        }
    }

    @Test void unsupportedWorkgroupRolesDoNotProveExternalFileAccess() {
        UserInfo user = new UserInfo(); user.setUserCode("reviewer");
        Binding binding = binding(); jdbc.update("update F_FILE_FOLDER_INFO set READ_POWER='W'");
        try (MockedStatic<SecurityMetadata> permissions = Mockito.mockStatic(SecurityMetadata.class)) {
            permissions.when(() -> SecurityMetadata.isTenantUser("tenant", "reviewer")).thenReturn(true);
            for (String role : List.of("developer", "projectMember", "D", "tenantMember", "unknown")) {
                permissions.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant", "reviewer", "lib")).thenReturn(role);
                Assertions.assertFalse(verifier.prove(app, user, List.of(binding)).get(binding.source()).authorized(), role);
            }
            permissions.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant", "reviewer", "lib")).thenReturn("manager");
            Assertions.assertTrue(verifier.prove(app, user, List.of(binding)).get(binding.source()).authorized());
        }
    }
    private static Binding binding() { return new Binding(TypedKey.of("external-file", JSONObject.of("fileId", "source")), TypedKey.of("external-file", JSONObject.of("fileId", "target")), "EXTERNAL_FILE", "R", "a".repeat(64)); }
    private void inject(String field, BaseDaoImpl<?, ?> dao) {
        dao.setDataSource(database); ReflectionTestUtils.setField(verifier, field, dao); List<String> columns = new ArrayList<>(), ids = new ArrayList<>();
        for (Field member : dao.getPoClass().getDeclaredFields()) { Column column = member.getAnnotation(Column.class); if (column == null) continue;
            String sqlType = member.getType() == Long.class ? "BIGINT" : member.getType() == Boolean.class ? "BOOLEAN" : java.util.Date.class.isAssignableFrom(member.getType()) ? "TIMESTAMP" : "VARCHAR(1024)";
            columns.add(column.name() + " " + sqlType); if (member.getAnnotation(Id.class) != null) ids.add(column.name());
        }
        columns.add("primary key(" + String.join(",", ids) + ")"); jdbc.execute("create table " + dao.getPoClass().getAnnotation(Table.class).name() + "(" + String.join(",", columns) + ")");
    }
}
