package net.locode.platform.specialty.dao;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;

import org.springframework.stereotype.Repository;

import java.util.List;

/** Reads release witnesses and registers index generations through the catalog's primary data source. */
@Repository("specialtyIndexDao")
public class SpecialtyIndexDao {
    private final SpecialtyCatalogDao catalog;

    public SpecialtyIndexDao(SpecialtyCatalogDao catalog) { this.catalog = catalog; }

    public record Batch(String manifestCommit, String manifestPath, String manifestHash, JSONArray changes, String changesHash) { }

    public void insertControl(String key, JSONObject value) {
        catalog.sql().update("INSERT INTO F_SPECIALTY_CONTROL (CONTROL_KEY,CONTROL_VALUE) VALUES (?,?)", key, value.toString());
    }

    public List<String> generationKeys() {
        return catalog.sql().queryForList("SELECT CONTROL_KEY FROM F_SPECIALTY_CONTROL WHERE CONTROL_KEY LIKE 'index:%'", String.class);
    }

    public Batch batch(long seq) {
        return catalog.sql().queryForObject("SELECT COMMIT_OID,MANIFEST_PATH,HEX(MANIFEST_HASH),CHANGESET_JSON,HEX(CHANGESET_HASH) " +
                "FROM F_SPECIALTY_RELEASE WHERE RELEASE_SEQ=? AND STATE_CODE='confirmed'",
                (rs, row) -> new Batch(rs.getString(1), rs.getString(2), rs.getString(3),
                        JSONArray.parseArray(rs.getString(4)), rs.getString(5)), seq);
    }

    public long releaseSequence(String release) {
        String value = catalog.one("SELECT RELEASE_SEQ FROM F_SPECIALTY_RELEASE WHERE RELEASE_ID=? AND STATE_CODE='confirmed'", release);
        if (value == null) throw SpecialtyCatalogDao.inconsistent();
        return Long.parseLong(value);
    }
}
