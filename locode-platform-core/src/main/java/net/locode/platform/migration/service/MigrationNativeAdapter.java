package net.locode.platform.migration.service;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.migration.dto.MigrationObjectType;
import net.locode.platform.resource.po.DataCatalog;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.resource.service.DictionaryManager;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.po.*;
import net.locode.platform.system.service.*;
import org.springframework.beans.BeanWrapper;
import org.springframework.beans.BeanWrapperImpl;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.*;

/** Native target boundary. No legacy permission, credential, or administrator fields are writable. */
@Component
public class MigrationNativeAdapter {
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

    public Map<MigrationObjectType, Map<String, JSONObject>> read() {
        return read(EnumSet.allOf(MigrationObjectType.class));
    }

    public Map<String, JSONObject> read(MigrationObjectType type) {
        return read(EnumSet.of(type)).get(type);
    }

    private Map<MigrationObjectType, Map<String, JSONObject>> read(Set<MigrationObjectType> requested) {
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
        return users.listUsersByProperties(Map.of("loginName", loginName)).stream()
                .anyMatch(user -> !userUnits.isInTenant(MigrationPolicy.TENANT, user.getUserCode()));
    }

    public String apply(MigrationObjectType type, String targetKey, JSONObject patch, String actor,
                        JSONObject initialRelation) {
        switch (type) {
            case UNIT -> {
                UnitInfo unit = targetKey == null ? new UnitInfo() : organizations.getUnitByCode(targetKey);
                require(unit != null && (targetKey == null || MigrationPolicy.TENANT.equals(unit.getTopUnit())));
                String previousPath = unit.getUnitPath();
                assign(unit, patch, unitFields());
                unit.setTopUnit(MigrationPolicy.TENANT); unit.setLastUpdator(actor);
                if (targetKey == null) {
                    UnitInfo parent = organizations.getUnitByCode(unit.getParentUnit());
                    require(parent != null && MigrationPolicy.TENANT.equals(parent.getTopUnit()));
                    unit.setCreator(actor); organizations.saveUnit(unit);
                }
                else if (!patch.containsKey("parentUnit")) { organizations.updateUnit(unit); }
                else {
                    UnitInfo parent = unit.getParentUnit() == null ? null : organizations.getUnitByCode(unit.getParentUnit());
                    require(parent == null || MigrationPolicy.TENANT.equals(parent.getTopUnit()));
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
                    associateCatalog(catalog.getCatalogCode(), actor);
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

    public void associateCatalog(String catalogCode, String actor) {
        DataCatalog catalog = dictionaries.getDataCatalog(catalogCode);
        require(catalog != null && MigrationPolicy.TENANT.equals(catalog.getTopUnit()));
        if (resources.listApplicationResources(MigrationPolicy.APPLICATION, "2", null).stream()
                .anyMatch(resource -> catalogCode.equals(resource.getResourceId()))) { return; }
        ApplicationResources resource = new ApplicationResources();
        resource.setApplicationId(MigrationPolicy.APPLICATION); resource.setTopUnit(MigrationPolicy.TENANT);
        resource.setResourceId(catalogCode); resource.setResourceType("2");
        resources.configureApplicationResources(resource, users.getUserByCode(actor));
    }

    private void validateRelation(UserUnit relation) {
        UnitInfo unit = organizations.getUnitByCode(relation.getUnitCode());
        require(unit != null && MigrationPolicy.TENANT.equals(unit.getTopUnit()));
        require(userUnits.isInTenant(MigrationPolicy.TENANT, relation.getUserCode()));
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
