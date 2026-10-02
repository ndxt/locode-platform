package net.locode.platform.migration.service;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.migration.dto.MigrationObjectType;
import net.locode.platform.resource.po.DataCatalog;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.resource.service.DictionaryManager;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.po.*;
import net.locode.platform.system.service.OrganizeManager;
import net.locode.platform.system.service.RolePowerManager;
import net.locode.platform.system.service.TenantManager;
import net.locode.platform.system.service.UserInfoManager;
import org.springframework.beans.BeanWrapper;
import org.springframework.beans.BeanWrapperImpl;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.*;

/** Native target boundary. No legacy permission, credential, or administrator fields are writable. */
@Component
public class MigrationNativeAdapter {
    @org.springframework.beans.factory.annotation.Autowired private MigrationPlatformSql platformSql;
    @org.springframework.beans.factory.annotation.Autowired private TenantManager tenantManager;
    @org.springframework.beans.factory.annotation.Autowired private net.locode.platform.config.ApplicationProperties properties;
    @org.springframework.beans.factory.annotation.Autowired private ApplicationInfoDao applications;
    @org.springframework.beans.factory.annotation.Autowired private ProjectWriteGateManager projectWriteGateManager;
    private final org.springframework.jdbc.core.JdbcTemplate jdbc;
    private final UserInfoManager users;
    private final OrganizeManager organizations;
    private final RolePowerManager roles;
    private final DictionaryManager dictionaries;
    private final UserUnitDao userUnits;
    private final ApplicationResourcesManager resources;

    public MigrationNativeAdapter(UserInfoManager users, OrganizeManager organizations,
                                  RolePowerManager roles, DictionaryManager dictionaries,
                                  UserUnitDao userUnits, ApplicationResourcesManager resources, javax.sql.DataSource dataSource) {
        jdbc = new org.springframework.jdbc.core.JdbcTemplate(dataSource);
        this.users = users; this.organizations = organizations; this.roles = roles;
        this.dictionaries = dictionaries; this.userUnits = userUnits; this.resources = resources;
    }

    public static String key(String... values) { return JSON.toJSONString(values); }

    /** Evaluation-only cache; never retained for a later request or used during native writes. */
    private static final class PlanningReads {
        final Map<String, DataCatalog> catalogs = new HashMap<>();
        final Map<String, String> weights = new HashMap<>();
    }
    public interface PlanningScope extends AutoCloseable { @Override void close(); }
    private final ThreadLocal<PlanningReads> planningReads = new ThreadLocal<>();
    public PlanningScope planningScope() {
        PlanningReads previous = planningReads.get(); planningReads.set(new PlanningReads());
        return () -> { if (previous == null) { planningReads.remove(); } else { planningReads.set(previous); } };
    }
    private DataCatalog planningCatalog(String code) {
        PlanningReads reads = planningReads.get();
        if (reads == null) { return dictionaries.getDataCatalog(code); }
        if (!reads.catalogs.containsKey(code)) { reads.catalogs.put(code, dictionaries.getDataCatalog(code)); }
        return reads.catalogs.get(code);
    }

    private final Map<String, String[]> collations = new java.util.concurrent.ConcurrentHashMap<>();
    /** Uses the target column's actual collation, including its padding and accent rules. */
    public String dictionaryIdentityToken(String identity) {
        String[] parts = JSON.parseObject(identity, String[].class);
        List<String> weights = new ArrayList<>();
        for (int i = 0; i < parts.length; i++) {
            String table = i == 0 ? "F_DATA_CATALOG" : "F_DATA_DICTIONARY", column = i == 0 ? "CATALOG_CODE" : "DATA_CODE";
            String[] rules = collations.computeIfAbsent(table + "." + column, ignored -> {
                var rows = jdbc.queryForList("select c.CHARACTER_SET_NAME,c.COLLATION_NAME,k.PAD_ATTRIBUTE from information_schema.COLUMNS c join information_schema.COLLATIONS k on k.COLLATION_NAME=c.COLLATION_NAME where c.TABLE_SCHEMA=database() and c.TABLE_NAME=? and c.COLUMN_NAME=?", table, column);
                if (rows.size() != 1) { throw MigrationPolicy.error("identity_collation"); }
                String charset = Objects.toString(rows.get(0).get("CHARACTER_SET_NAME"), ""), collation = Objects.toString(rows.get(0).get("COLLATION_NAME"), "");
                if (!charset.matches("[A-Za-z0-9_]+") || !collation.matches("[A-Za-z0-9_]+")) { throw MigrationPolicy.error("identity_collation"); }
                return new String[]{charset, collation, Objects.toString(rows.get(0).get("PAD_ATTRIBUTE"), "")};
            });
            String parameter = "PAD SPACE".equals(rules[2]) ? "rtrim(?)" : "?";
            String value = parts[i], cacheKey = key(table, column, value);
            PlanningReads reads = planningReads.get();
            java.util.function.Supplier<String> query = () -> jdbc.queryForObject("select hex(weight_string(convert(" + parameter + " using " + rules[0] + ") collate " + rules[1] + "))", String.class, value);
            weights.add(reads == null ? query.get() : reads.weights.computeIfAbsent(cacheKey, ignored -> query.get()));
        }
        return JSON.toJSONString(weights);
    }

    public Map<MigrationObjectType, Map<String, JSONObject>> read() {
        return read(EnumSet.allOf(MigrationObjectType.class));
    }

    public Map<String, JSONObject> read(MigrationObjectType type) {
        return read(EnumSet.of(type)).get(type);
    }

    private Map<MigrationObjectType, Map<String, JSONObject>> read(Set<MigrationObjectType> requested) {
        if (platformSql != null) { return readSql(requested); }
        Map<MigrationObjectType, Map<String, JSONObject>> result = new EnumMap<>(MigrationObjectType.class);
        for (MigrationObjectType type : MigrationObjectType.values()) { result.put(type, new LinkedHashMap<>()); }
        for (UnitInfo unit : requested.contains(MigrationObjectType.UNIT) ? organizations.listUnitInfosByParams(MigrationPolicy.TENANT, new HashMap<>()) : List.<UnitInfo>of()) {
            result.get(MigrationObjectType.UNIT).put(unit.getUnitCode(), project(unit, unitFields()));
        }
        List<UserUnit> memberships = requested.contains(MigrationObjectType.USER) || requested.contains(MigrationObjectType.USER_UNIT) || requested.contains(MigrationObjectType.USER_ROLE)
                ? userUnits.listUserUnitsByTenant(MigrationPolicy.TENANT) : List.of();
        Set<String> codes = new HashSet<>();
        for (UserUnit membership : memberships) {
            codes.add(membership.getUserCode());
            result.get(MigrationObjectType.USER_UNIT).put(membership.getUserUnitId(), project(membership, relationFields()));
        }
        if (requested.contains(MigrationObjectType.USER) && !codes.isEmpty()) {
            for (UserInfo user : users.listUsersByCodes(codes)) {
                JSONObject userFields = project(user, userFields());
                userFields.put("_protected", !"M".equals(user.getUserType()) || userUnits.listUserTenantCodes(user.getUserCode()).size() != 1
                        || SecurityMetadata.isTenantAdmin(MigrationPolicy.TENANT, user.getUserCode()));
                result.get(MigrationObjectType.USER).put(user.getUserCode(), userFields);
            }
        }
        for (RoleInfo role : requested.contains(MigrationObjectType.ROLE) || requested.contains(MigrationObjectType.USER_ROLE) ? roles.listRolesByApplication(MigrationPolicy.APPLICATION) : List.<RoleInfo>of()) {
            if (!MigrationPolicy.TENANT.equals(role.getTopUnit()) || !"S".equals(role.getRoleType())) { continue; }
            result.get(MigrationObjectType.ROLE).put(role.getRoleCode(), project(role, "roleName", "roleDesc"));
            for (Object value : requested.contains(MigrationObjectType.USER_ROLE) ? roles.listRoleUserByRole(role.getRoleCode()) : List.of()) {
                JSONObject row = (JSONObject) JSON.toJSON(value);
                String userCode = row.getString("userCode");
                if (codes.contains(userCode)) {
                    UserRole member = roles.getUserRoleById(userCode, role.getRoleCode());
                    if (member != null) {
                        result.get(MigrationObjectType.USER_ROLE).put(key(userCode, role.getRoleCode()),
                                project(member, "userCode", "roleCode", "changeDesc"));
                    }
                }
            }
        }
        for (DataCatalog catalog : requested.contains(MigrationObjectType.DICTIONARY) || requested.contains(MigrationObjectType.POSITION) ? dictionaries.listDataCatalogs(Map.of("topUnit", MigrationPolicy.TENANT), null) : List.<DataCatalog>of()) {
            MigrationObjectType type = specialCatalog(catalog.getCatalogCode()) ? MigrationObjectType.POSITION : MigrationObjectType.DICTIONARY;
            if (!requested.contains(type)) { continue; }
            JSONObject catalogFields = project(catalog, "catalogName", "catalogType", "catalogDesc");
            catalogFields.put("_builtin", !"D".equals(catalog.getCatalogStyle()));
            result.get(type).put(key(catalog.getCatalogCode()), catalogFields);
            for (DataDictionary item : dictionaries.listDataDictionaries(Map.of("catalogCode", catalog.getCatalogCode()))) {
                JSONObject fields = project(item, dictionaryFields());
                fields.put("_builtin", "F".equals(item.getDataStyle()) || "S".equals(item.getDataStyle()));
                result.get(type).put(key(catalog.getCatalogCode(), item.getDataCode()), fields);
            }
        }
        return result;
    }

    /** Lock native rows before the last target fingerprint check. SQL identifiers are compile-time constants. */
    public void lock(MigrationObjectType type, String key, JSONObject source) {
        String sql; Object[] args;
        switch (type) {
            case UNIT -> { sql = "select UNIT_CODE from F_UNIT_INFO where TOP_UNIT=? for update"; args = new Object[]{MigrationPolicy.TENANT}; }
            case USER -> { sql = "select USER_CODE from F_USER_INFO where USER_CODE=? or LOGIN_NAME=? for update";
                args = new Object[]{key, source == null ? null : source.getString("loginName")}; }
            case ROLE -> { sql = "select ROLE_CODE from F_ROLE_INFO where APPLICATION_ID=? for update"; args = new Object[]{MigrationPolicy.APPLICATION}; }
            case USER_UNIT -> { sql = "select USER_UNIT_ID from F_USER_UNIT where TOP_UNIT=? for update"; args = new Object[]{MigrationPolicy.TENANT}; }
            case USER_ROLE -> { sql = "select ROLE_CODE from F_ROLE_INFO where APPLICATION_ID=? for update"; args = new Object[]{MigrationPolicy.APPLICATION}; }
            default -> { sql = "select CATALOG_CODE from F_DATA_CATALOG where TOP_UNIT=? for update"; args = new Object[]{MigrationPolicy.TENANT}; }
        }
        jdbc.queryForList(sql, args);
        if (type == MigrationObjectType.DICTIONARY || type == MigrationObjectType.POSITION) {
            jdbc.queryForList("select CATALOG_CODE,DATA_CODE from F_DATA_DICTIONARY where CATALOG_CODE in "
                    + "(select CATALOG_CODE from F_DATA_CATALOG where TOP_UNIT=?) for update", MigrationPolicy.TENANT);
        }
    }

    public boolean isForeignLogin(String loginName) {
        if (loginName == null || loginName.isBlank()) { return false; }
        return users.listUsersByProperties(Map.of("loginName", loginName)).stream()
                .anyMatch(user -> !userUnits.isInTenant(MigrationPolicy.TENANT, user.getUserCode()));
    }

    public String keyProblem(MigrationObjectType type, String identity, JSONObject fields) {
        if (identity == null) { return null; }
        if (Set.of(MigrationObjectType.USER, MigrationObjectType.UNIT, MigrationObjectType.ROLE).contains(type) && (identity.length() > 32 || identity.isBlank())) { return "INVALID_PRIMARY_KEY"; }
        if (type == MigrationObjectType.USER) {
            UserInfo user = users.getUserByCode(identity);
            if (user == null) { return null; }
            if (!userUnits.isInTenant(MigrationPolicy.TENANT, identity)) { return "PRIMARY_KEY_OCCUPIED"; }
            if (!Objects.equals(user.getLoginName(), fields.getString("loginName"))) { return "PRIMARY_IDENTITY_MISMATCH"; }
        } else if (type == MigrationObjectType.UNIT) {
            UnitInfo unit = organizations.getUnitByCode(identity);
            if (unit != null && !MigrationPolicy.TENANT.equals(unit.getTopUnit())) { return "PRIMARY_KEY_OCCUPIED"; }
        } else if (type == MigrationObjectType.ROLE) {
            RoleInfo role = roles.getRoleByCode(identity);
            if (role != null && (!MigrationPolicy.TENANT.equals(role.getTopUnit()) || !MigrationPolicy.APPLICATION.equals(role.getApplicationId()) || !"S".equals(role.getRoleType()))) { return "PRIMARY_KEY_OCCUPIED"; }
        } else if (type == MigrationObjectType.DICTIONARY || type == MigrationObjectType.POSITION) {
            String catalogCode = JSON.parseArray(identity).getString(0); DataCatalog catalog = planningCatalog(catalogCode);
            if (catalog != null && !MigrationPolicy.TENANT.equals(catalog.getTopUnit())) { return "PRIMARY_KEY_OCCUPIED"; }
            if (catalog != null && !catalogCode.equals(catalog.getCatalogCode())) { return "PRIMARY_KEY_EQUIVALENT"; }
            var keys = JSON.parseArray(identity);
            if (catalog != null && keys.size() == 2) {
                var items = dictionaries.listDataDictionaries(Map.of("catalogCode", catalogCode, "dataCode", keys.getString(1)));
                if (items.stream().anyMatch(item -> !keys.getString(1).equals(item.getDataCode()))) { return "PRIMARY_KEY_EQUIVALENT"; }
            }
        }
        return null;
    }

    public String apply(MigrationObjectType type, String targetKey, JSONObject patch, String actor,
                        JSONObject initialRelation) {
        if (platformSql != null) { return applySql(type, targetKey, patch, actor, initialRelation); }
        switch (type) {
            case UNIT -> {
                UnitInfo unit = targetKey == null ? new UnitInfo() : organizations.getUnitByCode(targetKey);
                require(unit != null && (targetKey == null || MigrationPolicy.TENANT.equals(unit.getTopUnit())));
                String previousPath = unit.getUnitPath();
                assign(unit, patch, unitFields());
                unit.setTopUnit(MigrationPolicy.TENANT); unit.setLastUpdator(actor);
                if (targetKey == null) {
                    UnitInfo parent = unit.getParentUnit() == null ? null : organizations.getUnitByCode(unit.getParentUnit());
                    require(patch.containsKey("parentUnit") && (unit.getParentUnit() == null || parent != null && MigrationPolicy.TENANT.equals(parent.getTopUnit())));
                    unit.setCreator(actor); organizations.saveUnit(unit);
                }
                else if (!patch.containsKey("parentUnit")) { organizations.updateUnit(unit); }
                else {
                    UnitInfo parent = unit.getParentUnit() == null ? null : organizations.getUnitByCode(unit.getParentUnit());
                    require(unit.getParentUnit() == null || parent != null && MigrationPolicy.TENANT.equals(parent.getTopUnit()));
                    String path = (parent == null ? "" : parent.getUnitPath()) + "/" + unit.getUnitCode();
                    require(previousPath == null || parent == null || !parent.getUnitPath().startsWith(previousPath + "/"));
                    require(parent == null || !Objects.equals(parent.getUnitCode(), unit.getUnitCode()));
                    unit.setUnitPath(path); organizations.updateUnit(unit);
                    if (previousPath != null && !previousPath.equals(path)) {
                        for (UnitInfo child : organizations.listUnitInfosByParams(MigrationPolicy.TENANT, new HashMap<>())) {
                            if (child.getUnitPath() != null && child.getUnitPath().startsWith(previousPath + "/")) {
                                child.setUnitPath(path + child.getUnitPath().substring(previousPath.length()));
                                organizations.updateUnit(child);
                            }
                        }
                    }
                }
                refresh("UnitInfo", MigrationPolicy.TENANT, null);
                return unit.getUnitCode();
            }
            case USER -> {
                UserInfo user = targetKey == null ? new UserInfo() : users.getUserByCode(targetKey);
                require(user != null);
                if (targetKey != null) {
                    require(userUnits.isInTenant(MigrationPolicy.TENANT, targetKey));
                    require("M".equals(user.getUserType()) && userUnits.listUserTenantCodes(targetKey).size() == 1);
                    require(!SecurityMetadata.isTenantAdmin(MigrationPolicy.TENANT, targetKey));
                }
                assign(user, patch, userFields()); user.setLastUpdator(actor);
                if (targetKey == null) {
                    require(initialRelation != null);
                    require(users.listUsersByProperties(Map.of("loginName", user.getLoginName())).isEmpty());
                    UserUnit relation = new UserUnit(); assign(relation, initialRelation, relationFields());
                    relation.setTopUnit(MigrationPolicy.TENANT); relation.setLastUpdator(actor);
                    String desiredStatus = user.getUserStatus();
                    user.setCreator(actor); users.createUser(user, relation);
                    validateRelation(relation);
                    if (!"T".equals(desiredStatus)) { users.changeUserStatus(user.getUserCode(), desiredStatus); }
                } else { users.updateUserInfo(user); }
                refresh("UserInfo", MigrationPolicy.TENANT, user.getUserCode());
                refresh("UserUnit", MigrationPolicy.TENANT, user.getUserCode());
                return user.getUserCode();
            }
            case ROLE -> {
                RoleInfo role = targetKey == null ? new RoleInfo() : roles.getRoleByCode(targetKey);
                require(role != null && (targetKey == null || MigrationPolicy.APPLICATION.equals(role.getApplicationId())
                        && MigrationPolicy.TENANT.equals(role.getTopUnit()) && "S".equals(role.getRoleType())));
                assign(role, patch, "roleName", "roleDesc");
                role.setApplicationId(MigrationPolicy.APPLICATION); role.setTopUnit(MigrationPolicy.TENANT);
                role.setRoleType("S"); role.setLastUpdator(actor);
                if (targetKey == null) { role.setCreator(actor); roles.saveRole(role); } else { roles.updateRole(role); }
                return role.getRoleCode();
            }
            case USER_UNIT -> {
                UserUnit relation = targetKey == null ? new UserUnit() : organizations.getUserUnit(targetKey);
                require(relation != null && (targetKey == null || MigrationPolicy.TENANT.equals(relation.getTopUnit())));
                assign(relation, patch, relationFields()); validateRelation(relation);
                relation.setTopUnit(MigrationPolicy.TENANT); relation.setLastUpdator(actor);
                if (targetKey == null) { relation.setLastUpdator(actor); organizations.saveUserUnit(relation); }
                else { organizations.updateUserUnit(relation); }
                refresh("UserUnit", MigrationPolicy.TENANT, relation.getUserCode());
                return relation.getUserUnitId();
            }
            case USER_ROLE -> {
                UserRole role;
                if (targetKey == null) { role = new UserRole(); assign(role, patch, "userCode", "roleCode", "changeDesc"); }
                else {
                    String[] identity = JSON.parseObject(targetKey, String[].class);
                    role = roles.getUserRoleById(identity[0], identity[1]); require(role != null);
                    // A member's identity and authorization stay fixed; only its descriptive note may change.
                    assign(role, patch, "changeDesc");
                }
                RoleInfo definition = roles.getRoleByCode(role.getRoleCode());
                require(definition != null && "S".equals(definition.getRoleType())
                        && MigrationPolicy.APPLICATION.equals(definition.getApplicationId())
                        && MigrationPolicy.TENANT.equals(definition.getTopUnit()));
                require(userUnits.isInTenant(MigrationPolicy.TENANT, role.getUserCode()));
                role.setTopUnit(MigrationPolicy.TENANT); if (targetKey == null) { role.setCreator(actor); }
                if (targetKey != null || roles.getUserRoleById(role.getUserCode(), role.getRoleCode()) == null) { roles.saveUserRole(role); }
                refresh("RoleUser", MigrationPolicy.TENANT, role.getUserCode());
                return key(role.getUserCode(), role.getRoleCode());
            }
            case DICTIONARY, POSITION -> {
                String[] identity = JSON.parseObject(targetKey, String[].class);
                DataCatalog catalog = dictionaries.getDataCatalog(identity[0]);
                require(catalog == null || MigrationPolicy.TENANT.equals(catalog.getTopUnit()));
                if (identity.length == 1) {
                    if (catalog == null) { catalog = new DataCatalog(); catalog.setCatalogCode(identity[0]);
                        catalog.setTopUnit(MigrationPolicy.TENANT); catalog.setCatalogStyle("D"); catalog.setCreator(actor); }
                    else { require("D".equals(catalog.getCatalogStyle())); }
                    boolean create = catalog.getCreateTime() == null;
                    assign(catalog, patch, "catalogName", "catalogType", "catalogDesc"); catalog.setLastUpdator(actor);
                    if (create) { dictionaries.saveNewDataCatalog(catalog); } else { dictionaries.updateDataCatalog(catalog); }
                    // MigrationManager associates the catalog once after apply, using the durable run's frozen generation.
                } else {
                    require(catalog != null);
                    DataDictionary item = dictionaries.listDataDictionaries(Map.of("catalogCode", identity[0], "dataCode", identity[1]))
                            .stream().findFirst().orElse(null);
                    if (item == null) { item = new DataDictionary(); item.setCatalogCode(identity[0]); item.setDataCode(identity[1]); item.setDataStyle("U"); }
                    else { require(!"F".equals(item.getDataStyle()) && !"S".equals(item.getDataStyle())); }
                    assign(item, patch, dictionaryFields()); dictionaries.upsertDataDictionary(item);
                }
                refresh("DataDictionary", identity[0], null);
                return targetKey;
            }
            default -> throw MigrationPolicy.error("unsupported");
        }
    }

    private Map<MigrationObjectType, Map<String, JSONObject>> readSql(Set<MigrationObjectType> requested) {
        Map<MigrationObjectType, Map<String, JSONObject>> all = new EnumMap<>(MigrationObjectType.class);
        for (MigrationObjectType type : MigrationObjectType.values()) { all.put(type, new LinkedHashMap<>()); }
        for (MigrationObjectType type : requested) {
            if (type == MigrationObjectType.DICTIONARY || type == MigrationObjectType.POSITION) { continue; }
            for (JSONObject row : platformSql.query(type.name())) {
                String identity = switch (type) {
                    case UNIT -> row.getString("unitCode"); case USER -> row.getString("userCode"); case ROLE -> row.getString("roleCode");
                    case USER_UNIT -> row.getString("userUnitId"); case USER_ROLE -> key(row.getString("userCode"), row.getString("roleCode"));
                    default -> throw MigrationPolicy.error("unsupported");
                };
                for (String extra : List.of("unitPath", "unitCode", "userUnitId")) {
                    if (type != MigrationObjectType.USER_UNIT || !"unitCode".equals(extra)) { row.remove(extra); }
                }
                if (type == MigrationObjectType.USER) {
                    row.remove("userCode"); UserInfo user = users.getUserByCode(identity);
                    row.put("_protected", user == null || !"M".equals(user.getUserType()) || userUnits.listUserTenantCodes(identity).size() != 1 || SecurityMetadata.isTenantAdmin(MigrationPolicy.TENANT, identity));
                }
                if (type == MigrationObjectType.ROLE) { row.remove("roleCode"); }
                all.get(type).put(identity, row);
            }
        }
        if (requested.contains(MigrationObjectType.DICTIONARY) || requested.contains(MigrationObjectType.POSITION)) {
            for (JSONObject row : platformSql.query("CATALOG")) {
                String code = row.getString("catalogCode"); MigrationObjectType type = specialCatalog(code) ? MigrationObjectType.POSITION : MigrationObjectType.DICTIONARY;
                if (!requested.contains(type)) { continue; }
                row.remove("catalogCode"); row.put("_builtin", !"D".equals(row.remove("catalogStyle"))); all.get(type).put(key(code), row);
            }
            for (JSONObject row : platformSql.query("DICTIONARY")) {
                String code = row.getString("catalogCode"), item = row.getString("dataCode"); MigrationObjectType type = specialCatalog(code) ? MigrationObjectType.POSITION : MigrationObjectType.DICTIONARY;
                if (!requested.contains(type)) { continue; }
                String style = row.getString("dataStyle"); row.remove("catalogCode"); row.remove("dataCode"); row.remove("dataStyle");
                row.put("_builtin", "F".equals(style) || "S".equals(style)); all.get(type).put(key(code, item), row);
            }
        }
        return all;
    }
    private String applySql(MigrationObjectType type, String identity, JSONObject patch, String actor, JSONObject initial) {
        return applySql(type, identity, patch, actor, initial, false);
    }
    private String applySql(MigrationObjectType type, String identity, JSONObject patch, String actor, JSONObject initial, boolean initialMembership) {
        require(identity != null);
        JSONObject existing = read(type).get(identity); boolean create = existing == null;
        if (existing != null) { require(!existing.getBooleanValue("_protected") && !existing.getBooleanValue("_builtin")); }
        JSONObject row = existing == null ? new JSONObject() : new JSONObject(existing); row.putAll(patch); require(keyProblem(type, identity, row) == null); row.remove("_builtin"); row.remove("_protected");
        row.put("topUnit", MigrationPolicy.TENANT); row.put("applicationId", MigrationPolicy.APPLICATION); row.put("creator", actor); row.put("lastUpdator", actor); row.put("createTime", new Date()); row.put("lastUpdateTime", new Date());
        String model; Class<?> entity; List<String> changed = new ArrayList<>(patch.keySet());
        switch (type) {
            case UNIT -> {
                model = "UNIT"; entity = UnitInfo.class; row.put("unitCode", identity);
                if (create) { tenantManager.assertCanCreateResource(MigrationPolicy.TENANT, "D"); }
                if (create || patch.containsKey("parentUnit")) {
                    // Only an explicit null parent means top level; missing/nonexistent parents remain errors.
                    require(row.containsKey("parentUnit"));
                    String parentCode = row.getString("parentUnit");
                    UnitInfo parent = parentCode == null ? null : organizations.getUnitByCode(parentCode);
                    require(parentCode == null || parent != null && MigrationPolicy.TENANT.equals(parent.getTopUnit()) && !identity.equals(parent.getUnitCode()) && parent.getUnitPath() != null);
                    UnitInfo old = organizations.getUnitByCode(identity);
                    require(parent == null || old == null || old.getUnitPath() == null || !parent.getUnitPath().startsWith(old.getUnitPath() + "/"));
                    String path = (parent == null ? "" : parent.getUnitPath()) + "/" + identity; row.put("unitPath", path); if (!create) { changed.add("unitPath"); }
                    if (!create && old.getUnitPath() != null && !old.getUnitPath().equals(path)) {
                        for (UnitInfo child : organizations.listUnitInfosByParams(MigrationPolicy.TENANT, new HashMap<>())) {
                            if (child.getUnitPath() != null && child.getUnitPath().startsWith(old.getUnitPath() + "/")) {
                                JSONObject update = JSONObject.of("unitCode", child.getUnitCode(), "topUnit", MigrationPolicy.TENANT, "unitPath", path + child.getUnitPath().substring(old.getUnitPath().length()));
                                platformSql.write("UNIT", UnitInfo.class, update, false, List.of("unitPath"));
                            }
                        }
                    }
                }
            }
            case USER -> {
                model = "USER"; entity = UserInfo.class; row.put("userCode", identity);
                require(users.listUsersByProperties(Map.of("loginName", row.getString("loginName"))).stream().allMatch(u -> identity.equals(u.getUserCode())));
                if (create) {
                    require(initial != null); tenantManager.assertCanCreateResource(MigrationPolicy.TENANT, "U");
                    row.put("userType", "M"); row.put("userPin", "用户根据email或者phone找回密码"); row.put("userWord", MigrationPolicy.TENANT + ":" + row.getString("loginName"));
                    row.put("pwdExpiredTime", com.centit.support.algorithm.DatetimeOpt.addDays(new Date(), properties.getApp().getPswValidityPeriod()));
                }
            }
            case ROLE -> { model = "ROLE"; entity = RoleInfo.class; row.put("roleCode", identity); row.put("roleType", "S"); }
            case USER_UNIT -> {
                model = "USER_UNIT"; entity = UserUnit.class; row.put("userUnitId", identity);
                UserUnit relation = new UserUnit(); assign(relation, rowWith(row, relationFields()), relationFields()); relation.setUserUnitId(identity); validateRelation(relation, initialMembership);
                require(organizations.listUserUnits(MigrationPolicy.TENANT, relation.getUserCode()).stream().noneMatch(r -> !identity.equals(r.getUserUnitId()) && Objects.equals(r.getUnitCode(), relation.getUnitCode()) && Objects.equals(r.getUserStation(), relation.getUserStation()) && Objects.equals(r.getUserRank(), relation.getUserRank())));
            }
            case USER_ROLE -> {
                model = "USER_ROLE"; entity = UserRole.class; String[] keys = JSON.parseObject(identity, String[].class); row.put("userCode", keys[0]); row.put("roleCode", keys[1]);
                RoleInfo role = roles.getRoleByCode(keys[1]); require(role != null && "S".equals(role.getRoleType()) && MigrationPolicy.APPLICATION.equals(role.getApplicationId()) && MigrationPolicy.TENANT.equals(role.getTopUnit()));
                require(userUnits.isInTenant(MigrationPolicy.TENANT, keys[0]));
            }
            default -> {
                String[] keys = JSON.parseObject(identity, String[].class); row.put("catalogCode", keys[0]);
                if (keys.length == 1) { model = "CATALOG"; entity = DataCatalog.class; row.put("catalogStyle", "D"); }
                else { model = "DICTIONARY"; entity = DataDictionary.class; row.put("dataCode", keys[1]); row.put("dataStyle", "U");
                    DataCatalog catalog = dictionaries.getDataCatalog(keys[0]); require(catalog != null && MigrationPolicy.TENANT.equals(catalog.getTopUnit())); }
            }
        }
        platformSql.write(model, entity, row, create, changed);
        if (type == MigrationObjectType.USER && create) {
            JSONObject relation = new JSONObject(initial); relation.put("userCode", identity);
            applySql(MigrationObjectType.USER_UNIT, com.centit.support.algorithm.UuidOpt.getUuidAsString22(), relation, actor, null, true);
        }
        if (type == MigrationObjectType.DICTIONARY || type == MigrationObjectType.POSITION) { refresh("DataDictionary", JSON.parseArray(identity).getString(0), null); }
        else { refresh(switch (type) { case UNIT -> "UnitInfo"; case USER -> "UserInfo"; case ROLE, USER_ROLE -> "RoleUser"; default -> "UserUnit"; }, MigrationPolicy.TENANT, row.getString("userCode")); }
        if (type == MigrationObjectType.USER) { refresh("UserUnit", MigrationPolicy.TENANT, identity); }
        return identity;
    }
    private static JSONObject rowWith(JSONObject row, String[] fields) { JSONObject result = new JSONObject(); for (String field : fields) { result.put(field, row.get(field)); } return result; }

    /** Called only when a new durable run is created, in its platform transaction. */
    public String captureTargetProjectGeneration(String actor) {
        if (!TransactionSynchronizationManager.isActualTransactionActive() || TransactionSynchronizationManager.isCurrentTransactionReadOnly())
            throw MigrationPolicy.error("project_generation_required");
        ApplicationInfo application = applications.getApplicationForUpdate(MigrationPolicy.APPLICATION);
        require(application != null && MigrationPolicy.TENANT.equals(application.getTopUnit())
                && "T".equals(application.getAppStatus()) && application.getGeneration() != null && application.getGeneration() >= 0
                && application.getProjectIdentity() != null && application.getProjectIdentity().matches("[A-Za-z0-9_-]{22}"));
        SecurityMetadata.assertResourceAdmin(application.getTopUnit(), actor);
        return Long.toString(application.getGeneration());
    }

    public <T> T withResourceConfiguration(String expectedGeneration, String actor, java.util.function.Supplier<T> work) {
        // The authenticated run actor is frozen by MigrationManager; do not read a User row before the App lock.
        UserInfo user = new UserInfo(); user.setUserCode(actor);
        return projectWriteGateManager.executeResourceConfiguration(MigrationPolicy.APPLICATION, expectedGeneration, user, work);
    }

    public void associateCatalog(String catalogCode, String actor, String expectedGeneration) {
        DataCatalog catalog = planningCatalog(catalogCode);
        require(catalog != null && MigrationPolicy.TENANT.equals(catalog.getTopUnit()));
        if (resources.listApplicationResources(MigrationPolicy.APPLICATION, "2", null).stream()
                .anyMatch(resource -> catalogCode.equals(resource.getResourceId()))) { return; }
        ApplicationResources resource = new ApplicationResources();
        resource.setApplicationId(MigrationPolicy.APPLICATION); resource.setTopUnit(MigrationPolicy.TENANT);
        resource.setResourceId(catalogCode); resource.setResourceType("2");
        resources.configureApplicationResources(resource, expectedGeneration, users.getUserByCode(actor));
    }

    private void validateRelation(UserUnit relation) { validateRelation(relation, false); }
    private void validateRelation(UserUnit relation, boolean initialMembership) {
        UnitInfo unit = organizations.getUnitByCode(relation.getUnitCode());
        require(unit != null && MigrationPolicy.TENANT.equals(unit.getTopUnit()));
        if (initialMembership) { require(users.getUserByCode(relation.getUserCode()) != null && userUnits.listUserTenantCodes(relation.getUserCode()).isEmpty()); }
        else { require(userUnits.isInTenant(MigrationPolicy.TENANT, relation.getUserCode())); }
        require(!dictionaries.listDataDictionaries(Map.of("catalogCode", MigrationPolicy.TENANT + "-ST", "dataCode", relation.getUserStation())).isEmpty());
        require(!dictionaries.listDataDictionaries(Map.of("catalogCode", MigrationPolicy.TENANT + "-RT", "dataCode", relation.getUserRank())).isEmpty());
        if ("T".equals(relation.getRelType())) {
            require(organizations.listUserUnits(MigrationPolicy.TENANT, relation.getUserCode()).stream()
                    .noneMatch(r -> "T".equals(r.getRelType()) && !Objects.equals(r.getUserUnitId(), relation.getUserUnitId())));
        }
    }

    public static boolean specialCatalog(String code) { return Set.of(MigrationPolicy.TENANT + "-ST", MigrationPolicy.TENANT + "-RT", MigrationPolicy.TENANT + "-DT").contains(code); }
    public static String[] unitFields() { return new String[]{"parentUnit", "unitName", "unitShortName", "unitDesc", "unitType", "unitOrder", "unitStatus", "depNo"}; }
    public static String[] userFields() { return new String[]{"loginName", "userName", "userDesc", "userOrder", "userStatus", "emailId"}; }
    public static String[] relationFields() { return new String[]{"userCode", "unitCode", "userStation", "userRank", "relType", "rankMemo"}; }
    public static String[] dictionaryFields() { return new String[]{"dataValue", "dataDesc", "extraCode", "dataStatus", "parentCode"}; }
    public static JSONObject project(Object bean, String... fields) {
        BeanWrapper wrapper = new BeanWrapperImpl(bean); JSONObject result = new JSONObject();
        for (String field : fields) { result.put(field, wrapper.getPropertyValue(field)); }
        return result;
    }
    private static void assign(Object bean, JSONObject patch, String... fields) {
        BeanWrapper wrapper = new BeanWrapperImpl(bean); Set<String> allowed = Set.of(fields);
        for (String field : patch.keySet()) { require(allowed.contains(field)); wrapper.setPropertyValue(field, patch.get(field)); }
    }
    private static void require(boolean condition) { if (!condition) { throw MigrationPolicy.error("scope_or_dependency"); } }
    private static void refresh(String cache, String key, String user) {
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override public void afterCommit() {
                CodeRepositoryCache.evictCache(cache, key);
                if (user != null) { SecurityMetadata.evictUserPowerInfo(user); }
            }
        });
    }
}
