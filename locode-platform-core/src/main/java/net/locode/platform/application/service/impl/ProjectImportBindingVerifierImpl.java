package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ApplicationResourcesDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.dto.ProjectImportBindingIndex.Binding;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ProjectImportBindingVerifier;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.resource.dao.DataCatalogDao;
import net.locode.platform.resource.dao.DataCheckRuleDao;
import net.locode.platform.resource.dao.DataDictionaryDao;
import net.locode.platform.resource.dao.DataServiceDao;
import net.locode.platform.resource.dao.RoleFormulaDao;
import net.locode.platform.resource.po.DataCatalog;
import net.locode.platform.resource.po.DataCheckRule;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.RoleFormula;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.datasource.DataSourceUtils;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** 实际平台库的最小目标证明。未覆盖的领域不返回proof，预检必须阻断，不能用包中声明代替。 */
@Component("projectImportBindingVerifier")
@Transactional(readOnly = true)
public class ProjectImportBindingVerifierImpl implements ProjectImportBindingVerifier {
    @Autowired private ApplicationInfoDao applications;
    @Autowired private ModuleInfoDao modules;
    @Autowired private ApplicationResourcesDao resources;
    @Autowired private DataServiceDao services;
    @Autowired private DataCatalogDao catalogs;
    @Autowired private DataDictionaryDao dictionaries;
    @Autowired private DataCheckRuleDao rules;
    @Autowired private RoleFormulaDao formulas;
    private static final Map<String, String> FIELDS = Map.of("module", "moduleId", "service", "serviceId", "catalog", "catalogCode", "rule", "ruleId", "formula", "formulaCode");

    @Override
    public Map<TypedKey, BindingProof> proveBindings(ApplicationInfo expected, UserInfo user,
                                                   List<ProjectImportDefinition> definitions, List<Binding> bindings) {
        ApplicationInfo actual = applications.getObjectById(expected == null ? null : expected.getApplicationId());
        if (actual == null || expected == null || user == null || user.getUserCode() == null
                || !ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(actual.getAppStatus())
                || !java.util.Objects.equals(actual.getProjectIdentity(), expected.getProjectIdentity())
                || !java.util.Objects.equals(actual.getTopUnit(), expected.getTopUnit())
                || actual.getProjectIdentity() == null || !actual.getProjectIdentity().matches("[A-Za-z0-9_-]{22}")) throw invalid();
        SecurityMetadata.assertAdminOrDeveloper(actual.getTopUnit(), actual.getApplicationId(), user.getUserCode());
        return proveAuthorized(actual, definitions, bindings);
    }

    /** The caller already proved the actual application; this seam enables actual-H2 indexed-query tests. */
    Map<TypedKey, BindingProof> proveAuthorized(ApplicationInfo application, List<ProjectImportDefinition> definitions, List<Binding> bindings) {
        if (definitions == null || bindings == null || definitions.size() > 10000 || bindings.size() > 10000) throw invalid();
        Map<TypedKey, List<ProjectImportDefinition>> sourceDefinitions = new HashMap<>();
        for (ProjectImportDefinition definition : definitions) sourceDefinitions.computeIfAbsent(definition.sourceKey(), ignored -> new ArrayList<>()).add(definition);
        Map<TypedKey, Set<String>> requiredServiceTypes = requiredServiceTypes(definitions);
        Map<String, List<Binding>> kinds = new LinkedHashMap<>();
        for (Binding binding : bindings) if (FIELDS.containsKey(binding.target().kind()))
            kinds.computeIfAbsent(binding.target().kind(), ignored -> new ArrayList<>()).add(binding);
        Map<String, String> authorizedServices = new HashMap<>();
        if (kinds.containsKey("service")) {
            Set<String> ids = new LinkedHashSet<>();
            for (Binding binding : kinds.get("service")) ids.add(binding.target().key().getString("serviceId"));
            String sql = "select * from F_APPLICATION_RESOURCES where APPLICATION_ID = ? and TOP_UNIT = ? and RESOURCE_TYPE = '1' and RESOURCE_ID in (" + placeholders(ids.size()) + ")";
            List<Object> parameters = new ArrayList<>(); parameters.add(application.getApplicationId()); parameters.add(application.getTopUnit()); parameters.addAll(ids);
            for (ApplicationResources resource : safe(resources.listObjectsBySql(sql, parameters.toArray())))
                if (Set.of("R", "W").contains(String.valueOf(resource.getAssociationType()))) authorizedServices.merge(resource.getResourceId(), resource.getAssociationType(), (first, second) -> "R".equals(first) || "R".equals(second) ? "R" : "W");
        }
        Map<TypedKey, BindingProof> result = new LinkedHashMap<>();
        for (Map.Entry<String, List<Binding>> group : kinds.entrySet()) {
            String kind = group.getKey(), field = FIELDS.get(kind); BaseDaoImpl<?, ?> dao = dao(kind);
            String column = column(kind); KeyColumn metadata = keyColumn(dao, column);
            Set<String> ids = new LinkedHashSet<>();
            for (Binding binding : group.getValue()) {
                String id = binding.target().key().getString(field);
                if (metadata.fits(id)) ids.add(id);
            }
            // Match requested identity through the real DB collation. A differently cased/accented native PK is a collision, not absence.
            Map<String, List<String>> matches = nativeMatches(dao, column, ids, metadata);
            Set<String> nativeIds = new LinkedHashSet<>(); for (List<String> values : matches.values()) nativeIds.addAll(values);
            Map<String, Object> nativeRows = rows(kind, dao, column, nativeIds);
            Map<String, List<DataDictionary>> catalogRows = "catalog".equals(kind) ? dictionaryRows(nativeIds) : Map.of();
            for (Binding binding : group.getValue()) {
                String requested = binding.target().key().getString(field); List<String> matched = matches.getOrDefault(requested, List.of());
                boolean fits = metadata.fits(requested);
                List<ProjectImportDefinition> sources = sourceDefinitions.getOrDefault(binding.source(), List.of());
                JSONObject source = sources.size() == 1 ? sources.get(0).body() : null;
                if ("NEW".equals(binding.mode())) {
                    boolean compatible = "module".equals(kind) && source != null && Set.of("O", "A").contains(String.valueOf(source.get("moduleType")));
                    result.put(binding.source(), new BindingProof(binding.target(), application.getTopUnit(), application.getApplicationId(), application.getProjectIdentity(),
                            true, fits, compatible, !matched.isEmpty(), false, null, "W", Map.of()));
                    continue;
                }
                if (matched.size() != 1 || !requested.equals(matched.get(0))) continue;
                Object row = nativeRows.get(matched.get(0)); if (row == null) continue;
                JSONObject body = portable(kind, row, catalogRows.getOrDefault(requested, List.of()));
                boolean authorized = authorized(application, kind, row, authorizedServices);
                boolean compatible = source != null && compatible(kind, source, body, application);
                if ("service".equals(kind) && requiredServiceTypes.getOrDefault(binding.source(), Set.of()).stream().anyMatch(type -> !type.equals(body.getString("serviceType")))) compatible = false;
                String access = "module".equals(kind) ? "W" : "service".equals(kind) ? authorizedServices.getOrDefault(requested, "R") : "R";
                result.put(binding.source(), new BindingProof(TypedKey.of(kind, JSONObject.of(field, body.get(field))), application.getTopUnit(), application.getApplicationId(), application.getProjectIdentity(),
                        authorized, fits, compatible, true, false, ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(body)), access, Map.of()));
            }
        }
        return Map.copyOf(result);
    }

    private static Map<TypedKey, Set<String>> requiredServiceTypes(List<ProjectImportDefinition> definitions) {
        Map<TypedKey, Set<String>> result = new HashMap<>();
        for (ProjectImportDefinition definition : definitions) {
            SnapshotDefinition nativeDefinition = new SnapshotDefinition(definition.sourceKey().kind(), definition.sourceKey().key(), definition.state(), definition.version(), definition.fileType(), definition.scope(), definition.body());
            for (SnapshotReference reference : ProjectSnapshotReferences.extract(nativeDefinition, new JSONArray())) {
                String type = ProjectSnapshotReferences.requiredServiceType(nativeDefinition, reference);
                if (type != null) result.computeIfAbsent(TypedKey.of(reference.kind(), reference.sourceKey()), ignored -> new LinkedHashSet<>()).add(type);
            }
        }
        return result;
    }

    private BaseDaoImpl<?, ?> dao(String kind) {
        return switch (kind) { case "module" -> modules; case "service" -> services; case "catalog" -> catalogs; case "rule" -> rules; case "formula" -> formulas; default -> throw invalid(); };
    }
    private static String column(String kind) {
        return switch (kind) { case "module" -> "MODULE_ID"; case "service" -> "SERVICE_ID"; case "catalog" -> "CATALOG_CODE"; case "rule" -> "RULE_ID"; case "formula" -> "FORMULA_CODE"; default -> throw invalid(); };
    }
    private static String table(BaseDaoImpl<?, ?> dao) { return dao.getPoClass().getAnnotation(jakarta.persistence.Table.class).name(); }
    private static String placeholders(int size) { return String.join(",", Collections.nCopies(size, "?")); }

    private static Map<String, List<String>> nativeMatches(BaseDaoImpl<?, ?> dao, String column, Set<String> ids, KeyColumn metadata) {
        if (ids.isEmpty()) return Map.of();
        String wanted = String.join(" union all ", Collections.nCopies(ids.size(), "select ? as REQUEST_KEY"));
        String plannedKey = "planned_collision.REQUEST_KEY";
        if (metadata.collation() != null) plannedKey = "convert(" + plannedKey + " using " + metadata.charset() + ") collate " + metadata.collation();
        else if (metadata.ignoreCase()) plannedKey = "cast(" + plannedKey + " as varchar_ignorecase(" + metadata.capacity() + "))";
        if (!safe(DatabaseOptUtils.listObjectsBySql(dao, "select count(*) from (" + wanted + ") planned_collision group by " + plannedKey + " having count(*) > 1", ids.toArray())).isEmpty()) throw invalid();
        String nativeColumn = "target." + column, requested = "wanted.REQUEST_KEY";
        if (metadata.collation() != null) {
            requested = "convert(" + requested + " using " + metadata.charset() + ") collate " + metadata.collation();
        }
        String sql = "select wanted.REQUEST_KEY, target." + column + " from (" + wanted + ") wanted join " + table(dao) + " target on " + nativeColumn + " = " + requested;
        Map<String, List<String>> result = new HashMap<>();
        for (Object[] row : safe(DatabaseOptUtils.listObjectsBySql(dao, sql, ids.toArray())))
            result.computeIfAbsent(String.valueOf(row[0]), ignored -> new ArrayList<>()).add(String.valueOf(row[1]));
        return result;
    }

    private Map<String, Object> rows(String kind, BaseDaoImpl<?, ?> dao, String column, Set<String> ids) {
        if (ids.isEmpty()) return Map.of();
        // Resource connection URL, username, password and extProps are unnecessary and are never loaded into the proof.
        String selection = "service".equals(kind) ? "SERVICE_ID,TOP_UNIT,SERVICE_NAME,SERVICE_TYPE,SERVICE_DESC" : "*";
        List<?> rows = dao.listObjectsBySql("select " + selection + " from " + table(dao) + " where " + column + " in (" + placeholders(ids.size()) + ")", ids.toArray());
        Map<String, Object> result = new HashMap<>();
        for (Object row : safe(rows)) result.put(portable(kind, row, List.of()).getString(FIELDS.get(kind)), row);
        return result;
    }

    private Map<String, List<DataDictionary>> dictionaryRows(Set<String> ids) {
        if (ids.isEmpty()) return Map.of();
        Map<String, List<DataDictionary>> result = new HashMap<>();
        for (DataDictionary row : safe(dictionaries.listObjectsBySql("select * from F_DATA_DICTIONARY where CATALOG_CODE in (" + placeholders(ids.size()) + ")", ids.toArray())))
            result.computeIfAbsent(row.getCatalogCode(), ignored -> new ArrayList<>()).add(row);
        return result;
    }

    private static JSONObject portable(String kind, Object row, List<DataDictionary> dictionaries) {
        if ("service".equals(kind)) {
            DataService service = (DataService) row;
            return JSONObject.of("serviceId", service.getServiceId(), "topUnit", service.getTopUnit(), "serviceName", service.getServiceName(), "serviceType", service.getServiceType(), "serviceDesc", service.getServiceDesc());
        }
        JSONObject body = ProjectSnapshotDatabaseLoader.entity(row);
        if ("catalog".equals(kind)) {
            List<JSONObject> entries = new ArrayList<>(); for (DataDictionary dictionary : dictionaries) entries.add(ProjectSnapshotDatabaseLoader.entity(dictionary));
            entries.sort(Comparator.<JSONObject, Integer>comparing(value -> value.getInteger("dataOrder"), Comparator.nullsLast(Integer::compareTo))
                    .thenComparing(value -> value.getString("dataCode"), Comparator.nullsLast(String::compareTo)));
            body.put("dataDictionaries", entries);
        }
        return body;
    }

    private static boolean authorized(ApplicationInfo application, String kind, Object row, Map<String, String> authorizedServices) {
        return switch (kind) {
            case "module" -> application.getApplicationId().equals(((ModuleInfo) row).getApplicationId());
            case "service" -> application.getTopUnit().equals(((DataService) row).getTopUnit()) && authorizedServices.containsKey(((DataService) row).getServiceId());
            case "catalog" -> application.getTopUnit().equals(((DataCatalog) row).getTopUnit()) || "system".equals(((DataCatalog) row).getTopUnit())
                    && Set.of("F", "S").contains(String.valueOf(((DataCatalog) row).getCatalogStyle()));
            case "rule" -> application.getTopUnit().equals(((DataCheckRule) row).getTopUnit()) || "system".equals(((DataCheckRule) row).getTopUnit());
            case "formula" -> application.getTopUnit().equals(((RoleFormula) row).getTopUnit());
            default -> false;
        };
    }

    private static boolean compatible(String kind, JSONObject source, JSONObject target, ApplicationInfo application) {
        if ("module".equals(kind)) {
            String type = source.getString("moduleType");
            return Set.of("O", "A", "C").contains(String.valueOf(type)) && type.equals(target.getString("moduleType"))
                    && (!"C".equals(type) || ModuleInfo.commonModuleId(application.getApplicationId()).equals(target.getString("moduleId")));
        }
        List<String> fields = switch (kind) {
            case "service" -> List.of("serviceType");
            case "catalog" -> List.of("catalogType", "fieldDesc");
            case "rule" -> List.of("ruleType", "ruleFormula", "ruleParamSum", "ruleParamDesc");
            case "formula" -> List.of("roleType", "roleFormula");
            default -> List.of();
        };
        if (fields.isEmpty()) return false;
        if ("service".equals(kind) && !Set.of("D", "M", "R", "E", "K", "B", "H", "A").contains(String.valueOf(target.get("serviceType")))) return false;
        if ("catalog".equals(kind) && !Set.of("T", "L").contains(String.valueOf(target.get("catalogType")))) return false;
        for (String field : fields) if (!java.util.Arrays.equals(ProjectArchiveSupport.canonicalBytes(source.get(field)), ProjectArchiveSupport.canonicalBytes(target.get(field)))) return false;
        if ("catalog".equals(kind)) {
            if (!(source.get("dataDictionaries") instanceof List<?> entries) || !(target.get("dataDictionaries") instanceof List<?> targetEntries)) return false;
            return java.util.Arrays.equals(ProjectArchiveSupport.canonicalBytes(dictionaryContracts(entries)), ProjectArchiveSupport.canonicalBytes(dictionaryContracts(targetEntries)));
        }
        return true;
    }
    private static List<JSONObject> dictionaryContracts(List<?> entries) {
        List<JSONObject> result = new ArrayList<>();
        for (Object value : entries) {
            JSONObject row = (JSONObject) value, contract = JSON.parseObject(row.toJSONString());
            for (String field : List.of("catalogCode", "topUnit", "sourceId", "creator", "createTime", "lastUpdator", "lastUpdateTime")) contract.remove(field);
            result.add(contract);
        }
        return result;
    }

    private static KeyColumn keyColumn(BaseDaoImpl<?, ?> dao, String column) {
        Connection connection = DataSourceUtils.getConnection(dao.getDataSource());
        try {
            String name = table(dao); int result = 0;
            String product = connection.getMetaData().getDatabaseProductName().toLowerCase(java.util.Locale.ROOT);
            if (product.contains("mysql") || product.contains("mariadb")) {
                try (PreparedStatement statement = connection.prepareStatement("select CHARACTER_MAXIMUM_LENGTH,CHARACTER_SET_NAME,COLLATION_NAME from information_schema.COLUMNS where TABLE_SCHEMA=? and lower(TABLE_NAME)=lower(?) and COLUMN_NAME=?")) {
                    statement.setString(1, connection.getCatalog()); statement.setString(2, name); statement.setString(3, column);
                    try (ResultSet rows = statement.executeQuery()) {
                        if (!rows.next()) throw invalid();
                        long size = rows.getLong(1); String charset = rows.getString(2), collation = rows.getString(3);
                        if (rows.next() || size < 1 || size > Integer.MAX_VALUE || charset == null || collation == null
                                || !charset.matches("[A-Za-z0-9_]+") || !collation.matches("[A-Za-z0-9_]+")) throw invalid();
                        return new KeyColumn((int) size, charset, collation, false);
                    }
                }
            }
            boolean ignoreCase = false;
            for (String candidate : new LinkedHashSet<>(List.of(name, name.toUpperCase(java.util.Locale.ROOT), name.toLowerCase(java.util.Locale.ROOT)))) {
                try (ResultSet rows = connection.getMetaData().getColumns(connection.getCatalog(), connection.getSchema(), candidate, null)) {
                    while (rows.next()) if (name.equalsIgnoreCase(rows.getString("TABLE_NAME")) && column.equalsIgnoreCase(rows.getString("COLUMN_NAME"))) {
                        int size = rows.getInt("COLUMN_SIZE");
                        if (size > 0) result = result == 0 ? size : Math.min(result, size);
                        if ("VARCHAR_IGNORECASE".equalsIgnoreCase(rows.getString("TYPE_NAME"))) ignoreCase = true;
                    }
                }
            }
            return new KeyColumn(result, null, null, ignoreCase);
        } catch (SQLException error) { throw invalid(); }
        finally { DataSourceUtils.releaseConnection(connection, dao.getDataSource()); }
    }
    private record KeyColumn(int capacity, String charset, String collation, boolean ignoreCase) {
        boolean fits(String value) {
            if (capacity < 1 || value == null || value.codePointCount(0, value.length()) > capacity
                    || !java.nio.charset.StandardCharsets.UTF_8.newEncoder().canEncode(value)) return false;
            if (charset == null || "utf8mb4".equalsIgnoreCase(charset)) return true;
            if ("ascii".equalsIgnoreCase(charset)) return value.codePoints().allMatch(code -> code < 128);
            if ("utf8".equalsIgnoreCase(charset) || "utf8mb3".equalsIgnoreCase(charset)) return value.codePoints().allMatch(code -> code <= 0xffff);
            try { return java.nio.charset.Charset.forName("latin1".equalsIgnoreCase(charset) ? "windows-1252" : charset).newEncoder().canEncode(value); }
            catch (IllegalArgumentException error) { return false; }
        }
    }
    private static <T> List<T> safe(List<T> values) { return values == null ? List.of() : values; }
    private static ObjectException invalid() { return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_import_reference.binding_invalid")); }
}
