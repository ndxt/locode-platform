package net.locode.platform.specialty.dao;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.specialty.po.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import javax.sql.DataSource;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.ArrayList;
import java.util.Collections;
import java.util.function.Supplier;

/** 领域目录的五表数据访问。发行时在同一主库事务中更新条目、候选、发行记录、操作回执和控制状态。 */
@Repository("specialtyCatalogDao")
public class SpecialtyCatalogDao extends BaseDaoImpl<SpecialtyControl, String> {
    public static final int INDEX_SCHEMA_VERSION = 2;

    private static final int IN_PAGE_SIZE = 500;
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;

    public SpecialtyCatalogDao(DataSource dataSource, PlatformTransactionManager transactionManager) {
        jdbc = new JdbcTemplate(dataSource);
        transaction = new TransactionTemplate(transactionManager);
    }

    public <T> T transaction(Supplier<T> work) { return transaction.execute(status -> work.get()); }

    /** The original MCP batch receipt contains only the members' published refs and hashes. */
    public boolean batchReceiptAllowed(List<String> ids) {
        if (ids.isEmpty()) return false;
        for (int offset = 0; offset < ids.size(); offset += IN_PAGE_SIZE) {
            List<String> page = ids.subList(offset, Math.min(ids.size(), offset + IN_PAGE_SIZE));
            Integer restricted = jdbc.queryForObject("SELECT COUNT(*) FROM F_SPECIALTY_CANDIDATE WHERE ALLOW_EXTERNAL_AGENT=0 "
                    + "AND CANDIDATE_ID IN " + inParameters(page.size()), Integer.class, page.toArray());
            if (restricted == null || restricted != 0) return false;
        }
        return true;
    }

    private static String inParameters(int count) {
        return "(" + String.join(",", Collections.nCopies(count, "?")) + ")";
    }

    public JdbcTemplate sql() { return jdbc; }

    public String one(String statement, Object... params) {
        List<String> rows = jdbc.query(statement, (rs, n) -> rs.getString(1), params);
        if (rows.size() > 1) throw inconsistent();
        return rows.isEmpty() ? null : rows.get(0);
    }

    public JSONObject object(String statement, Object... params) {
        String row = one(statement, params);
        return row == null ? null : JSON.parseObject(row);
    }

    public JSONObject control(String key, boolean lock) {
        List<SpecialtyControl> rows = jdbc.query("SELECT CONTROL_KEY, CONTROL_VALUE FROM F_SPECIALTY_CONTROL WHERE CONTROL_KEY=?"
                + (lock ? " FOR UPDATE" : ""), (rs, n) -> {
            SpecialtyControl row = new SpecialtyControl();
            row.setControlKey(rs.getString(1));
            row.setControlValue(JSON.parseObject(rs.getString(2)));
            return row;
        }, key);
        if (rows.size() != 1 || !key.equals(rows.get(0).getControlKey())) throw inconsistent();
        JSONObject v = rows.get(0).getControlValue();
        if (v == null) throw inconsistent();
        boolean catalog = "catalog".equals(key);
        if (serial(v, "schemaVersion") != (catalog ? 1 : INDEX_SCHEMA_VERSION)) throw inconsistent();
        serial(v, "workerEpoch");
        if (catalog) {
            long confirmed = serial(v, "confirmedSeq");
            long semantic = serial(v, "semanticSeq");
            if (semantic > confirmed ||
                    ((confirmed == 0) != (v.get("confirmedReleaseId") == null))) throw inconsistent();
        } else {
            long applied = serial(v, "appliedSeq");
            if (!(v.get("indexUuid") instanceof String uuid) || uuid.isBlank() ||
                    !List.of("building","serving","retired").contains(v.getString("state"))
                    || (v.get("applyingSeq") != null && serial(v, "applyingSeq") != applied + 1)) throw inconsistent();
        }
        return v;
    }

    private static long serial(JSONObject v, String field) {
        Object n = v.get(field);
        if (!(n instanceof Integer || n instanceof Long) || ((Number)n).longValue() < 0) throw inconsistent();
        return ((Number)n).longValue();
    }

    public void saveControl(String key, JSONObject json) {
        if (jdbc.update("UPDATE F_SPECIALTY_CONTROL SET CONTROL_VALUE=? WHERE CONTROL_KEY=?", json.toString(), key) != 1)
            throw inconsistent();
    }

    public String commit(long seq) {
        if (seq == 0) return null;
        String oid = one("SELECT COALESCE(CATALOG_BASE_OID,COMMIT_OID) FROM F_SPECIALTY_RELEASE " +
                "WHERE RELEASE_SEQ=? AND STATE_CODE='confirmed'", seq);
        if (oid == null) throw inconsistent();
        return oid;
    }


    public long databaseTime() {
        return Long.parseLong(one("SELECT CAST(UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3))*1000 AS UNSIGNED)"));
    }

    public String headVersion(String entryId) {
        return headVersions(List.of(entryId)).getString(entryId);
    }

    public JSONObject headVersions(List<String> ids) {
        JSONObject heads = new JSONObject();
        // Related entries can exceed the number of candidates in a release.
        for (int start = 0; start < ids.size(); start += IN_PAGE_SIZE) {
            List<String> keys = ids.subList(start, Math.min(start + IN_PAGE_SIZE, ids.size()));
            jdbc.query("SELECT ENTRY_ID,HEAD_VERSION FROM F_SPECIALTY_ENTRY WHERE ENTRY_ID IN " + inParameters(keys.size()),
                    rs -> { heads.put(rs.getString(1), rs.getString(2)); }, keys.toArray());
        }
        return heads;
    }

    public String publicHeadHash(String entryId) {
        return one("SELECT LOWER(HEX(CONTENT_HASH)) FROM F_SPECIALTY_ENTRY WHERE ENTRY_ID=? AND WITHDRAW_SEQ IS NULL", entryId);
    }

    public String withdrawnHeadHash(String entryId, String version) {
        return one("SELECT LOWER(HEX(CONTENT_HASH)) FROM F_SPECIALTY_ENTRY WHERE ENTRY_ID=? AND HEAD_VERSION=? AND WITHDRAW_SEQ IS NOT NULL",
                entryId, version);
    }

    public record PublicHead(String commit, String contentHash, long confirmedSeq) {}

    public PublicHead publicHead(String entryId) {
        List<PublicHead> rows = jdbc.query("""
                SELECT COALESCE(R.CATALOG_BASE_OID,R.COMMIT_OID), LOWER(HEX(E.CONTENT_HASH)), R.RELEASE_SEQ
                FROM F_SPECIALTY_ENTRY E
                JOIN F_SPECIALTY_CONTROL C ON C.CONTROL_KEY='catalog'
                JOIN F_SPECIALTY_RELEASE R ON R.RELEASE_ID=JSON_UNQUOTE(JSON_EXTRACT(C.CONTROL_VALUE,'$.confirmedReleaseId'))
                WHERE E.ENTRY_ID=? AND E.WITHDRAW_SEQ IS NULL AND R.STATE_CODE='confirmed'
                """, (rs, i) -> new PublicHead(rs.getString(1), rs.getString(2), rs.getLong(3)), entryId);
        return rows.isEmpty() ? null : rows.get(0);
    }

    public JSONObject candidateSnapshots(List<String> ids, boolean external) {
        JSONObject snapshots = new JSONObject();
        for (int offset = 0; offset < ids.size(); offset += IN_PAGE_SIZE) {
            List<String> page = ids.subList(offset, Math.min(ids.size(), offset + IN_PAGE_SIZE));
            String query = "SELECT CANDIDATE_ID,SNAPSHOT_REF FROM F_SPECIALTY_CANDIDATE WHERE CANDIDATE_ID IN "
                    + inParameters(page.size()) + (external ? " AND ALLOW_EXTERNAL_AGENT=1" : "");
            jdbc.query(query, rs -> { snapshots.put(rs.getString(1), JSON.parseObject(rs.getString(2))); }, page.toArray());
        }
        return snapshots;
    }

    public List<String> publishedCandidates(String entryId, String version) {
        return jdbc.queryForList("SELECT CANDIDATE_ID FROM F_SPECIALTY_CANDIDATE WHERE ENTRY_ID=? AND VERSION_CODE=? AND STATUS_CODE='published'",
                String.class, entryId, version);
    }

    public void deleteCandidate(String candidateId) {
        if (jdbc.update("DELETE FROM F_SPECIALTY_CANDIDATE WHERE CANDIDATE_ID=?", candidateId) != 1) throw inconsistent();
    }

    public SpecialtyOperation operation(String id) {
        List<SpecialtyOperation> rows = jdbc.query("""
                SELECT ACTION_CODE, ACTOR_CODE, CHANNEL_CODE, REQUEST_HASH, STATE_CODE, RESULT_JSON, RELEASE_ID
                FROM F_SPECIALTY_OPERATION WHERE OPERATION_ID=?
                """, (rs, n) -> {
            SpecialtyOperation row = new SpecialtyOperation();
            row.setOperationId(id);
            row.setActionCode(rs.getString(1));
            row.setActorCode(rs.getString(2));
            row.setChannelCode(rs.getString(3));
            row.setRequestHash(rs.getBytes(4));
            row.setStateCode(rs.getString(5));
            row.setResultJson(JSON.parseObject(rs.getString(6)));
            row.setReleaseId(rs.getString(7));
            return row;
        }, id);
        return rows.isEmpty() ? null : rows.get(0);
    }

    public record FrozenRelease(JSONObject inputRef, long createdAtMillis) {}

    public FrozenRelease frozenRelease(String releaseId) {
        List<FrozenRelease> rows = jdbc.query("SELECT FROZEN_INPUT_REF,CREATED_AT FROM F_SPECIALTY_RELEASE WHERE RELEASE_ID=?",
                (rs, i) -> new FrozenRelease(JSON.parseObject(rs.getString(1)),
                        rs.getObject(2, LocalDateTime.class).toInstant(ZoneOffset.UTC).toEpochMilli()), releaseId);
        if (rows.size() != 1) throw inconsistent();
        return rows.get(0);
    }

    /** Persist the exact target before any push. Concurrent attempts may only choose that same commit. */
    public void pinPreparedCommit(String releaseId, String oid) {
        int assigned = jdbc.update("UPDATE F_SPECIALTY_RELEASE SET COMMIT_OID=? " +
                "WHERE RELEASE_ID=? AND STATE_CODE='prepared' AND COMMIT_OID IS NULL", oid, releaseId);
        if (assigned != 1 && !oid.equals(one("SELECT COMMIT_OID FROM F_SPECIALTY_RELEASE WHERE RELEASE_ID=?", releaseId)))
            throw inconsistent();
    }

    public String pendingOperation(String releaseId) {
        return one("SELECT OPERATION_ID FROM F_SPECIALTY_OPERATION WHERE RELEASE_ID=? AND STATE_CODE='pending'", releaseId);
    }

    public JSONObject pendingRequest(String operationId) {
        return object("SELECT INPUT_REF FROM F_SPECIALTY_OPERATION WHERE OPERATION_ID=?", operationId);
    }

    public void insertOperation(SpecialtyOperation op) {
        jdbc.update("""
                INSERT INTO F_SPECIALTY_OPERATION(OPERATION_ID, ACTION_CODE, ACTOR_CODE, CHANNEL_CODE, REQUEST_HASH,
                    STATE_CODE, RELEASE_ID, INPUT_REF, CREATED_AT) VALUES(?,?,?,?,?,'pending',?,?,UTC_TIMESTAMP(3))
                """, op.getOperationId(), op.getActionCode(), op.getActorCode(), op.getChannelCode(), op.getRequestHash(),
                op.getReleaseId(), op.getInputRef() == null ? null : op.getInputRef().toString());
    }

    public void completeOperation(SpecialtyOperation op) {
        int count = jdbc.update("""
                UPDATE F_SPECIALTY_OPERATION SET STATE_CODE='succeeded', CANDIDATE_ID=?, RESULT_REVISION=?,
                    SNAPSHOT_EXTERNAL_OK=?, RESULT_JSON=?, INPUT_REF=NULL, FINISHED_AT=?
                WHERE OPERATION_ID=? AND STATE_CODE='pending'
                """, op.getCandidateId(), op.getResultRevision(), op.getSnapshotExternalOk(), op.getResultJson().toString(),
                LocalDateTime.ofInstant(op.getFinishedAt().toInstant(), ZoneOffset.UTC), op.getOperationId());
        if (count != 1) throw inconsistent();
    }

    public void insertRelease(SpecialtyRelease batch) {
        jdbc.update("""
                INSERT INTO F_SPECIALTY_RELEASE(RELEASE_ID, STATE_CODE, REPO_KEY, GIT_ALGORITHM, PARENT_OID,
                    MANIFEST_PATH, ITEM_COUNT, CHANGESET_JSON, CHANGESET_HASH, FROZEN_INPUT_REF, CREATED_AT)
                VALUES(?,'prepared','specialty','sha1',?,?,?,?,?,?,UTC_TIMESTAMP(3))
                """, batch.getReleaseId(), batch.getParentOid(), batch.getManifestPath(), batch.getItemCount(),
                batch.getChangesetJson().toString(), batch.getChangesetHash(), batch.getFrozenInputRef().toString());
    }

    public void confirmRelease(String releaseId, long seq, String oid, String manifestHash) {
        int count = jdbc.update("""
                UPDATE F_SPECIALTY_RELEASE SET RELEASE_SEQ=?, STATE_CODE='confirmed', MANIFEST_HASH=UNHEX(?),
                    CONFIRMED_AT=UTC_TIMESTAMP(3) WHERE RELEASE_ID=? AND STATE_CODE='prepared' AND COMMIT_OID=?
                """, seq, manifestHash, releaseId, oid);
        if (count != 1) throw inconsistent();
    }

    public void withdrawHead(String entryId, String version, long seq) {
        if (jdbc.update("UPDATE F_SPECIALTY_ENTRY SET WITHDRAW_SEQ=? WHERE ENTRY_ID=? AND HEAD_VERSION=? AND WITHDRAW_SEQ IS NULL",
                seq, entryId, version) != 1) throw inconsistent();
    }

    public void deleteEntry(String entryId, String version, String contentHash) {
        if (jdbc.update("DELETE FROM F_SPECIALTY_ENTRY WHERE ENTRY_ID=? AND HEAD_VERSION=? AND CONTENT_HASH=UNHEX(?)",
                entryId, version, contentHash) != 1) throw inconsistent();
        jdbc.update("DELETE FROM F_SPECIALTY_CANDIDATE WHERE ENTRY_ID=?", entryId);
    }

    public void saveHead(SpecialtyEntry entry) {
        jdbc.update("""
                INSERT INTO F_SPECIALTY_ENTRY(ENTRY_ID, HEAD_VERSION, PUBLISH_SEQ, PUBLISH_ITEM_NO, CONTENT_HASH)
                VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE HEAD_VERSION=VALUES(HEAD_VERSION),
                    PUBLISH_SEQ=VALUES(PUBLISH_SEQ), PUBLISH_ITEM_NO=VALUES(PUBLISH_ITEM_NO), WITHDRAW_SEQ=NULL,
                    CONTENT_HASH=VALUES(CONTENT_HASH)
                """, entry.getEntryId(), entry.getHeadVersion(), entry.getPublishSeq(), entry.getPublishItemNo(),
                entry.getContentHash());
    }

    public void saveCandidate(SpecialtyCandidate c) {
        jdbc.update("""
                INSERT INTO F_SPECIALTY_CANDIDATE(CANDIDATE_ID, REVISION_NO, STATUS_CODE, ENTRY_ID, VERSION_CODE, BASE_REF,
                    TITLE_TEXT, CONTENT_HASH, EVIDENCE_ID, ALLOW_EXTERNAL_AGENT, SNAPSHOT_REF, UPDATED_AT)
                VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE
                    REVISION_NO=VALUES(REVISION_NO), STATUS_CODE=VALUES(STATUS_CODE), ENTRY_ID=VALUES(ENTRY_ID),
                    VERSION_CODE=VALUES(VERSION_CODE), BASE_REF=VALUES(BASE_REF), TITLE_TEXT=VALUES(TITLE_TEXT),
                    CONTENT_HASH=VALUES(CONTENT_HASH), EVIDENCE_ID=VALUES(EVIDENCE_ID), ALLOW_EXTERNAL_AGENT=VALUES(ALLOW_EXTERNAL_AGENT),
                    SNAPSHOT_REF=VALUES(SNAPSHOT_REF), UPDATED_AT=VALUES(UPDATED_AT)
                """, c.getCandidateId(), c.getRevisionNo(), c.getStatusCode(), c.getEntryId(), c.getVersionCode(), c.getBaseRef(),
                c.getTitleText(), c.getContentHash(), c.getEvidenceId(), c.getAllowExternalAgent(), c.getSnapshotRef().toString(),
                LocalDateTime.ofInstant(c.getUpdatedAt().toInstant(), ZoneOffset.UTC));
    }

    public JSONObject listCandidates(JSONObject filters, JSONObject page, boolean external) {
        StringBuilder where = new StringBuilder(" WHERE 1=1");
        List<Object> args = new ArrayList<>();
        if (external) where.append(" AND ALLOW_EXTERNAL_AGENT=1");
        if (filters.containsKey("status")) {
            where.append(" AND STATUS_CODE=?");
            args.add(filters.get("status"));
        }
        for (String field : List.of("updatedFrom","updatedBefore")) {
            if (filters.containsKey(field)) {
                where.append(field.equals("updatedFrom") ? " AND UPDATED_AT>=?" : " AND UPDATED_AT<?");
                args.add(LocalDateTime.ofInstant(java.time.Instant.ofEpochMilli(filters.getLongValue(field)), ZoneOffset.UTC));
            }
        }
        return transaction(() -> {
            page.put("total", jdbc.queryForObject("SELECT COUNT(*) FROM F_SPECIALTY_CANDIDATE" + where, Long.class,args.toArray()));
            args.add(page.get("limit"));
            args.add(page.get("offset"));
            page.put("items", jdbc.query("SELECT CANDIDATE_ID,REVISION_NO,STATUS_CODE,UPDATED_AT,ENTRY_ID,VERSION_CODE,TITLE_TEXT " +
                            "FROM F_SPECIALTY_CANDIDATE" + where +
                            " ORDER BY UPDATED_AT DESC,CANDIDATE_ID LIMIT ? OFFSET ?", (rs, n) -> {
                        LocalDateTime at = rs.getObject(4,LocalDateTime.class);
                        return JSONObject.of("candidateId", rs.getString(1), "revision", rs.getLong(2),
                                "status", rs.getString(3), "updatedAt", at == null ? null : at.toInstant(ZoneOffset.UTC).toEpochMilli(),
                                "entry", JSONObject.of("entryId", rs.getString(5), "version", rs.getString(6), "title", rs.getString(7)));
                    }, args.toArray()));
            return page;
        });
    }

    public static ObjectException inconsistent() {
        return new ObjectException(ResponseData.ERROR_INTERNAL_SERVER_ERROR, I18nSupport.getMessage("error.specialty.storage.history"));
    }
}
