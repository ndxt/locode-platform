package net.locode.platform.application.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ImportMappingObjectKey;
import net.locode.platform.application.po.ApplicationImportMapping;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.framework.common.I18nSupport;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.sql.Statement;
import java.util.*;

@Repository("applicationImportMappingDao")
public class ApplicationImportMappingDao extends BaseDaoImpl<ApplicationImportMapping, String> {
    public List<ApplicationImportMapping> listMappingsBySource(ApplicationInfo target, String sourceIdentity,
                                                              Collection<ImportMappingObjectKey> keys) {
        List<Object> parameters = scope(target);
        parameters.add(sourceIdentity);
        return query("SOURCE_PROJECT_IDENTITY = ?", "PORTABLE_KEY", parameters, keys);
    }

    /** 故意不按 identity 过滤：同名重建项目的遗留映射必须被读出并明确阻断。反向索引非唯一。 */
    public List<ApplicationImportMapping> listMappingsByTarget(ApplicationInfo target, Collection<ImportMappingObjectKey> keys) {
        return query("1 = 1", "TARGET_ID", scope(target), keys);
    }

    private List<ApplicationImportMapping> query(String predicate, String indexColumn, List<Object> parameters,
                                                 Collection<ImportMappingObjectKey> keys) {
        if (keys.isEmpty()) return List.of();
        Map<String, TreeSet<String>> byKind = new TreeMap<>();
        for (ImportMappingObjectKey key : keys)
            byKind.computeIfAbsent(key.kind(), ignored -> new TreeSet<>()).add(key.indexKey());
        List<String> conditions = new ArrayList<>();
        for (Map.Entry<String, TreeSet<String>> group : byKind.entrySet()) {
            conditions.add("(OBJECT_KIND = ? AND " + indexColumn + " IN ("
                    + String.join(",", java.util.Collections.nCopies(group.getValue().size(), "?")) + "))");
            parameters.add(group.getKey()); parameters.addAll(group.getValue());
        }
        return listObjectsBySql("SELECT * FROM F_APPLICATION_IMPORT_MAPPING WHERE TARGET_TOP_UNIT = ? "
                + "AND TARGET_APPLICATION_ID = ? AND " + predicate + " AND (" + String.join(" OR ", conditions) + ")"
                + (TransactionSynchronizationManager.isActualTransactionActive()
                    && !TransactionSynchronizationManager.isCurrentTransactionReadOnly()
                    ? " ORDER BY OBJECT_KIND,PORTABLE_KEY,MAPPING_ID FOR UPDATE" : ""),
                parameters.toArray());
    }

    private static List<Object> scope(ApplicationInfo target) {
        List<Object> result = new ArrayList<>();
        result.add(target.getTopUnit()); result.add(target.getApplicationId());
        return result;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void insertMappings(List<ApplicationImportMapping> rows) {
        if (rows.isEmpty()) return;
        List<Object[]> parameters = new ArrayList<>();
        for (ApplicationImportMapping row : rows) parameters.add(new Object[]{row.getMappingId(), row.getTargetTopUnit(),
                row.getTargetApplicationId(), row.getTargetProjectIdentity(), row.getSourceProjectIdentity(), row.getObjectKind(),
                row.getPortableKey(), row.getSourceKeyJson(), row.getTargetId(), row.getTargetKeyJson(), row.getMappingMode(),
                row.getLastSourceDigest(), row.getLastImportedTargetDigest(), row.getLastOperationId(), row.getCreateTime(), row.getLastUpdateTime()});
        assertBatch(getJdbcTemplate().batchUpdate("INSERT INTO F_APPLICATION_IMPORT_MAPPING (MAPPING_ID,TARGET_TOP_UNIT,"
                + "TARGET_APPLICATION_ID,TARGET_PROJECT_IDENTITY,SOURCE_PROJECT_IDENTITY,OBJECT_KIND,PORTABLE_KEY,SOURCE_KEY_JSON,"
                + "TARGET_ID,TARGET_KEY_JSON,MAPPING_MODE,LAST_SOURCE_DIGEST,LAST_IMPORTED_TARGET_DIGEST,LAST_OPERATION_ID,CREATE_TIME,LAST_UPDATE_TIME) "
                + "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", parameters));
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void updateMappings(List<MappingUpdate> rows) {
        if (rows.isEmpty()) return;
        List<Object[]> parameters = new ArrayList<>();
        for (MappingUpdate update : rows) {
            ApplicationImportMapping row = update.row(); ApplicationImportMapping expected = update.expected();
            parameters.add(new Object[]{row.getTargetId(), row.getTargetKeyJson(), row.getMappingMode(),
                    row.getLastSourceDigest(), row.getLastImportedTargetDigest(), row.getLastOperationId(),
                    row.getLastUpdateTime(), expected.getMappingId(), expected.getTargetTopUnit(), expected.getTargetApplicationId(),
                    expected.getTargetProjectIdentity(), expected.getSourceProjectIdentity(), expected.getObjectKind(), expected.getPortableKey(),
                    expected.getSourceKeyJson(), expected.getTargetId(), expected.getTargetKeyJson(), expected.getMappingMode(),
                    expected.getLastSourceDigest(), expected.getLastImportedTargetDigest(), expected.getLastOperationId()});
        }
        assertBatch(getJdbcTemplate().batchUpdate("UPDATE F_APPLICATION_IMPORT_MAPPING SET TARGET_ID=?,TARGET_KEY_JSON=?,MAPPING_MODE=?,LAST_SOURCE_DIGEST=?,"
                + "LAST_IMPORTED_TARGET_DIGEST=?,LAST_OPERATION_ID=?,LAST_UPDATE_TIME=? WHERE MAPPING_ID=? AND TARGET_TOP_UNIT=? "
                + "AND TARGET_APPLICATION_ID=? AND TARGET_PROJECT_IDENTITY=? AND SOURCE_PROJECT_IDENTITY=? AND OBJECT_KIND=? "
                + "AND PORTABLE_KEY=? AND SOURCE_KEY_JSON=? AND TARGET_ID=? AND TARGET_KEY_JSON=? AND MAPPING_MODE=? "
                + "AND LAST_SOURCE_DIGEST=? AND LAST_IMPORTED_TARGET_DIGEST=? AND LAST_OPERATION_ID=?", parameters));
    }

    private static void assertBatch(int[] counts) {
        for (int count : counts) if (count != 1 && count != Statement.SUCCESS_NO_INFO)
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.project_import_mapping.changed"));
    }

    public record MappingUpdate(ApplicationImportMapping row, ApplicationImportMapping expected) { }
}
