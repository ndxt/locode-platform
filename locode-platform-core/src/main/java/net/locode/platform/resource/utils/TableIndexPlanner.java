package net.locode.platform.resource.utils;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.DBType;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.resource.po.TableStruct;
import net.locode.platform.resource.vo.TableIndexInfo;
import org.apache.commons.lang3.StringUtils;

import java.sql.DatabaseMetaData;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;

/** Additive index publication. Omission never authorizes removing an existing physical index. */
public final class TableIndexPlanner {
    private TableIndexPlanner() {
    }

    public static List<String> plan(TableStruct table, DBType dbType, JSONObject physical,
                                    boolean existingTable) {
        List<TableIndexInfo> requested = table.fetchIndexes();
        if (requested == null || requested.isEmpty()) return List.of();
        if (!"T".equals(table.getTableType())) fail("error.611.index_definition_invalid");
        Set<String> columns = new HashSet<>();
        table.toTableInfo(dbType).getColumns().forEach(column ->
                columns.add(column.getColumnName().toLowerCase(Locale.ROOT)));
        String identifierCase = existingTable && physical != null
                ? physical.getString("unquotedIdentifierCase") : "preserved";
        JSONArray indexes = physical == null ? null : physical.getJSONArray("indexes");
        if (existingTable && (physical == null || indexes == null
                || !"jdbc-verification".equals(physical.getString("source"))
                || identifierCase == null || !List.of("upper", "lower", "preserved").contains(identifierCase)
                || !Objects.equals(fold(table.getTableName(), identifierCase), physical.getString("tableName")))) {
            fail("error.611.index_evidence_unavailable");
        }
        List<String> result = new ArrayList<>();
        Set<String> names = new HashSet<>();
        for (TableIndexInfo desired : requested) {
            String sql = desired.buildCreateIndexSql(table.getTableName());
            if (!names.add(desired.getIndexName().toLowerCase(Locale.ROOT))
                    || desired.getIndexFields().stream().anyMatch(field -> !columns.contains(field.toLowerCase(Locale.ROOT)))) {
                fail("error.611.index_definition_invalid");
            }
            List<JSONObject> matches = new ArrayList<>();
            if (indexes != null) {
                for (Object value : indexes) {
                    if (!(value instanceof JSONObject)) fail("error.611.index_evidence_unavailable");
                    JSONObject row = (JSONObject) value;
                    if (Objects.equals(fold(desired.getIndexName(), identifierCase), row.getString("name"))) {
                        matches.add(row);
                    }
                }
            }
            if (matches.isEmpty()) {
                result.add(sql);
                continue;
            }
            matches.sort(java.util.Comparator.comparingInt(row -> row.getIntValue("sequence")));
            boolean equal = matches.size() == desired.getIndexFields().size();
            for (int i = 0; equal && i < matches.size(); i++) {
                JSONObject row = matches.get(i);
                Integer type = row.getInteger("type");
                equal = Objects.equals(row.get("unique"), "UNIQUE".equals(desired.getIndexType()))
                        && Objects.equals(row.getInteger("sequence"), i + 1)
                        && Objects.equals(row.getString("columnName"), fold(desired.getIndexFields().get(i), identifierCase))
                        && "A".equals(row.getString("direction"))
                        && StringUtils.isBlank(row.getString("filter"))
                        && (Objects.equals(type, (int) DatabaseMetaData.tableIndexOther)
                            || Objects.equals(type, (int) DatabaseMetaData.tableIndexClustered));
            }
            if (!equal) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.611.index_definition_conflict", desired.getIndexName()));
            }
        }
        return result;
    }

    private static String fold(String value, String rule) {
        return "upper".equals(rule) ? value.toUpperCase(Locale.ROOT)
                : "lower".equals(rule) ? value.toLowerCase(Locale.ROOT) : value;
    }

    private static void fail(String key) {
        throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage(key));
    }
}
