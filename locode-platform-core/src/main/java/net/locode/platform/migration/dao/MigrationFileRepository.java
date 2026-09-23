package net.locode.platform.migration.dao;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import net.locode.platform.file.dao.FileStoreInfoDao;
import net.locode.platform.file.po.FileStoreInfo;
import net.locode.platform.file.service.FileStore;
import net.locode.platform.migration.service.MigrationFingerprint;
import net.locode.platform.migration.service.MigrationPolicy;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import javax.sql.DataSource;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.List;

/** Immutable file bodies and transactional metadata. Never deletes a previous body on replacement. */
@Repository
public class MigrationFileRepository {
    public static final String MODULE = "tenant-migration";
    private final JdbcTemplate jdbc;
    private final FileStore files;
    private final FileStoreInfoDao stores;
    public MigrationFileRepository(DataSource source, FileStore files, FileStoreInfoDao stores) {
        this.jdbc = new JdbcTemplate(source); this.files = files; this.stores = stores;
    }
    public record Document(String id, String digest, long size, JSONObject content) { }
    public static String id(String name) { return MigrationFingerprint.of(List.of(MODULE, MigrationPolicy.TENANT, MigrationPolicy.SOURCE, name)).substring(0, 32); }
    public void lockTenant() {
        if (jdbc.queryForList("select TOP_UNIT from F_TENANT_INFO where TOP_UNIT=? for update", MigrationPolicy.TENANT).size() != 1) {
            throw MigrationPolicy.error("forbidden");
        }
    }
    public Document read(String id) {
        var rows = jdbc.queryForList("select FILE_MD5,FILE_SIZE from F_FILE_INFO where FILE_ID=? and TOP_UNIT=? and MODULE_ID=?", id, MigrationPolicy.TENANT, MODULE);
        if (rows.isEmpty()) { return null; }
        String digest = (String) rows.get(0).get("FILE_MD5");
        FileStoreInfo metadata = stores.getObjectById(digest);
        if (metadata == null) { throw MigrationPolicy.error("state_storage"); }
        try (var input = files.loadFileStream(metadata)) {
            return new Document(id, digest, ((Number) rows.get(0).get("FILE_SIZE")).longValue(), JSON.parseObject(new String(input.readAllBytes(), StandardCharsets.UTF_8)));
        } catch (Exception failure) { throw new org.springframework.dao.DataAccessResourceFailureException(MigrationPolicy.error("state_storage").getMessage(), failure); }
    }
    public Document write(JSONObject content) {
        try {
            byte[] bytes = JSON.toJSONBytes(content, JSONWriter.Feature.WriteMapNullValue);
            String digest = HexFormat.of().formatHex(MessageDigest.getInstance("MD5").digest(bytes));
            FileStoreInfo metadata = files.saveFile(digest, new ByteArrayInputStream(bytes));
            stores.mergeFileStoreInfo(metadata);
            String fileId = id("version:" + digest);
            if (jdbc.queryForObject("select count(*) from F_FILE_INFO where FILE_ID=?", Integer.class, fileId) == 0) {
                insert(fileId, digest, bytes.length, "immutable-version");
            }
            return new Document(fileId, digest, bytes.length, content);
        } catch (Exception failure) { throw new org.springframework.dao.DataAccessResourceFailureException(MigrationPolicy.error("state_storage").getMessage(), failure); }
    }
    public void replaceHead(Document previous, Document next) {
        if (previous == null) { insert(id("head"), next.digest(), next.size(), "state-head"); return; }
        int changed = jdbc.update("update F_FILE_INFO set FILE_MD5=?,FILE_SIZE=? where FILE_ID=? and TOP_UNIT=? and MODULE_ID=? and FILE_MD5=?",
                next.digest(), next.size(), previous.id(), MigrationPolicy.TENANT, MODULE, previous.digest());
        if (changed != 1) { throw MigrationPolicy.error("stale"); }
    }
    private void insert(String fileId, String digest, long size, String tag) {
        String library = id("library"), folder = id("private-folder");
        if (jdbc.queryForObject("select count(*) from F_FILE_LIBRARY_INFO where LIBRARY_ID=?", Integer.class, library) == 0) {
            jdbc.update("insert into F_FILE_LIBRARY_INFO (LIBRARY_ID,LIBRARY_NAME,LIBRARY_TYPE,TOP_UNIT,IS_DELETED,CREATE_TIME) values (?,?, 'U',?, 0,CURRENT_TIMESTAMP)", library, "基础数据迁移状态", MigrationPolicy.TENANT);
            jdbc.update("insert into F_FILE_FOLDER_INFO (FOLDER_ID,LIBRARY_ID,FOLDER_NAME,PARENT_FOLDER,READ_POWER,WRITE_POWER,CREATE_TIME) values (?,?,?,?,'P','P',CURRENT_TIMESTAMP)", folder, library, "迁移私有记录", library);
        }
        jdbc.update("insert into F_FILE_INFO (FILE_ID,FILE_MD5,FILE_SIZE,TOP_UNIT,LIBRARY_ID,FOLDER_ID,FILE_NAME,FILE_CATALOG,FILE_TYPE,FILE_STATE,MODULE_ID,OPT_TAG,CREATE_TIME) values (?,?,?,?,?,?,?,'C','json','N',?,?,CURRENT_TIMESTAMP)",
                fileId, digest, size, MigrationPolicy.TENANT, library, folder, tag + ".json", MODULE, tag);
    }
}
