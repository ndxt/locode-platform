package net.locode.platform.application.service.impl;

import net.locode.platform.application.dao.ApplicationDocumentDao;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;

class DocumentRecycleListTest {
    @Test
    void recycleListReturnsOnlyDeletedDocumentsWithoutBody() {
        SingleConnectionDataSource source = new SingleConnectionDataSource(
            "jdbc:h2:mem:document_recycle;MODE=MySQL;DATABASE_TO_LOWER=TRUE", "sa", "", true);
        try {
            JdbcTemplate jdbc = new JdbcTemplate(source);
            jdbc.execute("create table f_application_document (doc_id varchar(32) primary key, "
                + "application_id varchar(32), module_id varchar(32), doc_type varchar(32), "
                + "doc_name varchar(100), doc_summary varchar(100), doc_content clob, "
                + "last_updator varchar(32), last_update_time timestamp, is_deleted varchar(1), "
                + "creator varchar(32), create_time timestamp)");
            jdbc.update("insert into f_application_document (doc_id, application_id, doc_type, doc_name, doc_content, is_deleted) "
                + "values ('deleted','app','requirement','deleted','body','T'), "
                + "('active','app','requirement','active','body','F'), "
                + "('other','other','requirement','other','body','T')");
            ApplicationDocumentDao dao = new ApplicationDocumentDao();
            dao.setDataSource(source);
            ApplicationDocumentManagerImpl manager = new ApplicationDocumentManagerImpl();
            ReflectionTestUtils.setField(manager, "applicationDocumentDao", dao);
            var result = manager.listDeletedDocuments("app");
            Assertions.assertEquals(1, result.size());
            Assertions.assertEquals("deleted", result.get(0).getDocId());
            Assertions.assertNull(result.get(0).getDocContent());
        } finally {
            source.destroy();
        }
    }
}
