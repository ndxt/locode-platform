package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import lombok.extern.slf4j.Slf4j;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.dto.MenuMutationRequest;
import net.locode.platform.application.dto.MenuSnapshot;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ModuleManager;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.dde.dao.RolePowerDao;
import net.locode.platform.dde.po.RolePower;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.ArtifactIdentity;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.page.po.PageDefine;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.page.service.PageDefineManager;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.BeanUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;

@Slf4j
@Service
@Transactional
public class ModuleManagerImpl implements ModuleManager {


    @Autowired
    private ModuleInfoDao moduleInfoDao;

    @Autowired
    private ApplicationInfoDao applicationInfoDao;

    @Autowired
    private RolePowerDao rolePowerDao;

    @Autowired
    private PageDefineManager pageDefineManager;

    @Autowired
    private ProjectWriteGateManager projectWriteGateManager;

    private static final Set<String> MENU_PATCH_FIELDS = Set.of("moduleId", "applicationId", "moduleType",
            "preModuleId", "moduleName", "pageCode", "isInToolbar", "orderInd", "iconUri");
    private static final int MAX_MENU_MUTATIONS = 100;

    @Override
    public MenuSnapshot getMenuSnapshot(String applicationId) {
        applicationId = ArtifactIdentity.normalize(applicationId);
        List<ModuleInfo> modules = new ArrayList<>();
        for (ModuleInfo module : moduleInfoDao.listModulesByApp(applicationId, false)) {
            if (applicationId.equals(module.getApplicationId()) && "O".equals(module.getModuleType())) {
                modules.add(module);
            }
        }
        modules.sort(Comparator.comparing(ModuleInfo::getModuleId));
        MenuSnapshot snapshot = new MenuSnapshot();
        snapshot.setApplicationId(applicationId);
        snapshot.setModules(modules);
        try {
            String content = "locode:menu:v1\0" + applicationId + "\0"
                    + JSON.toJSONString(canonicalJson(JSON.toJSON(modules)));
            snapshot.setFingerprint(HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(content.getBytes(StandardCharsets.UTF_8))));
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException("SHA-256 is unavailable", error);
        }
        return snapshot;
    }

    private static Object canonicalJson(Object value) {
        if (value instanceof Map<?, ?> map) {
            Map<String, Object> sorted = new TreeMap<>();
            map.forEach((key, item) -> sorted.put((String) key, canonicalJson(item)));
            return sorted;
        }
        if (value instanceof Collection<?> values) {
            return values.stream().map(ModuleManagerImpl::canonicalJson).toList();
        }
        return value;
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public MenuSnapshot mutateMenus(String applicationId, MenuMutationRequest request, UserInfo currentUser) {
        applicationId = ArtifactIdentity.normalize(applicationId);
        projectWriteGateManager.requireScope(applicationId, ProjectWriteGateManager.WriteMode.CONTENT);
        if (request == null || StringUtils.isBlank(request.getExpectedFingerprint())) {
            throw menuError("error.menu.invalid_mutation");
        }
        List<JSONObject> creates = request.getCreates() == null ? List.of() : request.getCreates();
        List<JSONObject> updates = request.getUpdates() == null ? List.of() : request.getUpdates();
        List<String> deletes = request.getDeleteModuleIds() == null ? List.of()
                : request.getDeleteModuleIds().stream().map(ArtifactIdentity::normalize).toList();
        if (creates.size() + updates.size() + deletes.size() > MAX_MENU_MUTATIONS) {
            throw menuError("error.menu.invalid_mutation");
        }
        MenuSnapshot before = getMenuSnapshot(applicationId);
        if (!before.getFingerprint().equals(request.getExpectedFingerprint())) {
            throw menuError("error.menu.outdated_snapshot");
        }
        Map<String, ModuleInfo> original = new LinkedHashMap<>();
        before.getModules().forEach(module -> original.put(module.getModuleId(), module));
        Map<String, ModuleInfo> after = new LinkedHashMap<>(original);
        Map<String, ModuleInfo> newModules = new LinkedHashMap<>();
        Map<String, ModuleInfo> changedModules = new LinkedHashMap<>();
        Set<String> identities = new HashSet<>();
        Set<String> changedParents = new HashSet<>();
        for (JSONObject create : creates) {
            String id = mutationIdentity(applicationId, create, identities);
            if (moduleInfoDao.getModuleById(id) != null) {
                throw menuError("error.menu.invalid_identity");
            }
            ModuleInfo module = new ModuleInfo();
            module.setApplicationId(applicationId);
            module.setModuleId(id);
            module.setIsInToolbar("T");
            applyMenuPatch(module, create);
            module.setPageCode(validatePageBinding(applicationId, module.getPageCode()));
            if (StringUtils.isBlank(module.getModuleName())) throw menuError("error.menu.invalid_mutation");
            after.put(id, module);
            newModules.put(id, module);
            changedParents.add(id);
        }
        for (JSONObject update : updates) {
            String id = mutationIdentity(applicationId, update, identities);
            ModuleInfo actual = original.get(id);
            if (actual == null) throw menuError("error.menu.invalid_identity");
            ModuleInfo merged = new ModuleInfo();
            BeanUtils.copyProperties(actual, merged);
            applyMenuPatch(merged, update);
            if (update.containsKey("pageCode")) {
                merged.setPageCode(validatePageBinding(applicationId, merged.getPageCode()));
            }
            after.put(id, merged);
            if (!sameMenuFields(actual, merged)) changedModules.put(id, merged);
            if (update.containsKey("preModuleId") && !Objects.equals(actual.getPreModuleId(), merged.getPreModuleId())) {
                changedParents.add(id);
            }
        }
        for (String id : deletes) {
            if (StringUtils.isBlank(id) || !identities.add(id) || !original.containsKey(id)) {
                throw menuError("error.menu.invalid_identity");
            }
            after.remove(id);
        }
        validateMenuParents(applicationId, after, changedParents, new HashSet<>(deletes));
        List<ModuleInfo> orderedCreates = new ArrayList<>(newModules.values());
        orderedCreates.sort(Comparator.comparingInt(module -> menuDepth(module.getModuleId(), after)));
        for (ModuleInfo module : orderedCreates) createModule(module, currentUser);
        for (Map.Entry<String, ModuleInfo> entry : changedModules.entrySet()) {
            updateModuleInfo(original.get(entry.getKey()), entry.getValue(), currentUser);
        }
        List<ModuleInfo> orderedDeletes = deletes.stream().map(original::get).sorted(
                Comparator.comparingInt((ModuleInfo module) -> menuDepth(module.getModuleId(), original)).reversed()).toList();
        for (ModuleInfo module : orderedDeletes) deleteModule(module);
        return newModules.isEmpty() && changedModules.isEmpty() && deletes.isEmpty() ? before : getMenuSnapshot(applicationId);
    }

    private String mutationIdentity(String applicationId, JSONObject patch, Set<String> identities) {
        if (patch == null || !MENU_PATCH_FIELDS.containsAll(patch.keySet())) {
            throw menuError("error.menu.invalid_mutation");
        }
        Object id = patch.get("moduleId");
        if (!(id instanceof String)) throw menuError("error.menu.invalid_identity");
        String text = ArtifactIdentity.normalize((String) id);
        if (StringUtils.isBlank(text) || applicationId.equals(text)
                || !identities.add(text)
                || (patch.containsKey("applicationId") && (!(patch.get("applicationId") instanceof String)
                    || !applicationId.equals(ArtifactIdentity.normalize(patch.getString("applicationId")))))
                || (patch.containsKey("moduleType") && !"O".equals(patch.get("moduleType")))) {
            throw menuError("error.menu.invalid_identity");
        }
        return text;
    }

    private void applyMenuPatch(ModuleInfo module, JSONObject patch) {
        if (patch.containsKey("preModuleId")) module.setPreModuleId(menuIdentity(patch, "preModuleId"));
        if (patch.containsKey("moduleName")) {
            String name = menuString(patch, "moduleName", false);
            if (StringUtils.isBlank(name)) throw menuError("error.menu.invalid_mutation");
            module.setModuleName(name);
        }
        if (patch.containsKey("pageCode")) module.setPageCode(menuIdentity(patch, "pageCode"));
        if (patch.containsKey("iconUri")) module.setIconUri(menuString(patch, "iconUri", true));
        if (patch.containsKey("isInToolbar")) {
            Object visible = patch.get("isInToolbar");
            if (!"T".equals(visible) && !"F".equals(visible)) throw menuError("error.menu.invalid_mutation");
            module.setIsInToolbar((String) visible);
        }
        if (patch.containsKey("orderInd")) {
            Object value = patch.get("orderInd");
            try {
                if (value == null) module.setOrderInd(null);
                else if (value instanceof String text && text.matches("0|-?[1-9][0-9]*")) {
                    module.setOrderInd(Long.parseLong(text));
                } else if (value instanceof Byte || value instanceof Short || value instanceof Integer || value instanceof Long) {
                    module.setOrderInd(((Number) value).longValue());
                } else if (value instanceof BigInteger integer) module.setOrderInd(integer.longValueExact());
                else if (value instanceof BigDecimal decimal) module.setOrderInd(decimal.longValueExact());
                else throw menuError("error.menu.invalid_mutation");
            } catch (ArithmeticException | NumberFormatException error) {
                throw menuError("error.menu.invalid_mutation");
            }
        }
    }

    private String menuIdentity(JSONObject patch, String key) {
        Object value = patch.get(key);
        if (value != null && !(value instanceof String)) throw menuError("error.menu.invalid_mutation");
        return StringUtils.trimToNull(ArtifactIdentity.normalize((String) value));
    }

    private String menuString(JSONObject patch, String key, boolean nullable) {
        Object value = patch.get(key);
        if (value == null && nullable) return null;
        if (!(value instanceof String text)) throw menuError("error.menu.invalid_mutation");
        if (text.length() > 255) throw menuError("error.menu.invalid_mutation");
        return nullable ? StringUtils.trimToNull(text) : text;
    }

    private static boolean sameMenuFields(ModuleInfo left, ModuleInfo right) {
        return Objects.equals(left.getPreModuleId(), right.getPreModuleId())
                && Objects.equals(left.getModuleName(), right.getModuleName())
                && Objects.equals(left.getPageCode(), right.getPageCode())
                && Objects.equals(left.getIsInToolbar(), right.getIsInToolbar())
                && Objects.equals(left.getOrderInd(), right.getOrderInd())
                && Objects.equals(left.getIconUri(), right.getIconUri());
    }

    private void validateMenuParents(String applicationId, Map<String, ModuleInfo> after,
            Set<String> changedParents, Set<String> deleted) {
        for (ModuleInfo module : after.values()) {
            String parent = module.getPreModuleId();
            if (StringUtils.isNotBlank(parent) && !applicationId.equals(parent)
                    && (deleted.contains(parent) || (changedParents.contains(module.getModuleId()) && !after.containsKey(parent)))) {
                throw menuError("error.menu.invalid_tree");
            }
            menuDepth(module.getModuleId(), after);
        }
    }

    private int menuDepth(String moduleId, Map<String, ModuleInfo> modules) {
        Set<String> visited = new HashSet<>();
        String id = moduleId;
        while (id != null && modules.containsKey(id)) {
            if (!visited.add(id)) throw menuError("error.menu.invalid_tree");
            id = modules.get(id).getPreModuleId();
        }
        return visited.size();
    }

    private ObjectException menuError(String key) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage(key));
    }

    @Override
    public ModuleInfo createModule(ModuleInfo moduleInfo, UserInfo currentUser) {
        normalizeModuleIdentity(moduleInfo);
        if (StringUtils.isBlank(moduleInfo.getApplicationId())) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID, I18nSupport.getMessage("error.611.application_id_blank"));
        }
        if ("C".equals(moduleInfo.getModuleType()) || "A".equals(moduleInfo.getModuleType())
                || StringUtils.equals(moduleInfo.getModuleId(), moduleInfo.getApplicationId() + "_files")
                || StringUtils.equals(moduleInfo.getModuleId(), moduleInfo.getApplicationId() + "_flow")) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "不能创建内部模块；通用模块由应用初始化创建");
        }
        moduleInfo.setPageCode(validatePageBinding(moduleInfo.getApplicationId(), moduleInfo.getPageCode()));
        ModuleInfo existing = StringUtils.isBlank(moduleInfo.getModuleId()) ? null
                : moduleInfoDao.getModuleById(moduleInfo.getModuleId());
        if (existing != null && "C".equals(existing.getModuleType())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.common_module_identity_collision", moduleInfo.getApplicationId()));
        }
        Date now = DatetimeOpt.currentUtilDate();
        moduleInfo.setCreator(currentUser.getUserCode());
        moduleInfo.setCreateTime(now);
        moduleInfo.setLastUpdator(currentUser.getUserCode());
        moduleInfo.setLastUpdateTime(now);
        moduleInfoDao.saveModuleInfo(moduleInfo);
        return moduleInfo;
    }

    @Override
    public void deleteModule(ModuleInfo moduleInfo) {
        moduleInfo.setModuleId(ArtifactIdentity.normalize(moduleInfo.getModuleId()));
        if ("C".equals(moduleInfo.getModuleType())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "通用模块不能删除");
        }
        ModuleInfo existing = moduleInfoDao.getModuleById(moduleInfo.getModuleId());
        if (existing != null && "C".equals(existing.getModuleType())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "通用模块不能删除");
        }
        if (moduleInfoDao.hasBusinessDependencies(moduleInfo.getModuleId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                "模块仍有关联接口、数据范围定义、流程上下文或子模块，请先处理业务归属后再删除");
        }
        rolePowerDao.deleteTargetPower(RolePower.POWER_TYPE_MODULE, moduleInfo.getModuleId());
        moduleInfoDao.deleteModule(moduleInfo.getModuleId());
    }

    @Override
    public ModuleInfo getModuleById(String moduleId) {
        return moduleInfoDao.getModuleById(ArtifactIdentity.normalize(moduleId));
    }

    @Override
    public void updateModuleInfo(ModuleInfo dbModuleInfo, ModuleInfo moduleInfo, UserInfo currentUser) {
        normalizeModuleIdentity(moduleInfo);
        if (StringUtils.isNotBlank(moduleInfo.getApplicationId())
                && !StringUtils.equals(dbModuleInfo.getApplicationId(), moduleInfo.getApplicationId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "模块不能移动到其他应用");
        }
        if (StringUtils.isBlank(moduleInfo.getModuleType())) {
            moduleInfo.setModuleType(dbModuleInfo.getModuleType());
        }
        if (!StringUtils.equals(dbModuleInfo.getModuleType(), moduleInfo.getModuleType())
                && ("C".equals(dbModuleInfo.getModuleType()) || "C".equals(moduleInfo.getModuleType())
                    || "A".equals(moduleInfo.getModuleType()))) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "不能修改通用模块类型或创建应用入口模块");
        }
        String pageCode = validatePageBinding(dbModuleInfo.getApplicationId(), moduleInfo.getPageCode());
        dbModuleInfo.setPreModuleId(moduleInfo.getPreModuleId());
        dbModuleInfo.setModuleName(moduleInfo.getModuleName());
        dbModuleInfo.setModuleType(moduleInfo.getModuleType());
        dbModuleInfo.setPageCode(pageCode);
        dbModuleInfo.setIsInToolbar(moduleInfo.getIsInToolbar());
        dbModuleInfo.setOrderInd(moduleInfo.getOrderInd());
        dbModuleInfo.setIconUri(moduleInfo.getIconUri());
        if (moduleInfo.getModuleConfig() != null) {
            dbModuleInfo.setModuleConfig(moduleInfo.getModuleConfig());
        }
        dbModuleInfo.setLastUpdator(currentUser.getUserCode());
        dbModuleInfo.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        moduleInfoDao.updateModuleInfo(dbModuleInfo);
    }


    private static void normalizeModuleIdentity(ModuleInfo module) {
        module.setModuleId(ArtifactIdentity.normalize(module.getModuleId()));
        module.setApplicationId(ArtifactIdentity.normalize(module.getApplicationId()));
        module.setPreModuleId(ArtifactIdentity.normalize(module.getPreModuleId()));
    }

    /** Menu pageCode is an artifact ID, never a workspace node ID or a path. */
    private String validatePageBinding(String applicationId, String pageCode) {
        String id = StringUtils.trimToNull(ArtifactIdentity.normalize(pageCode));
        if (id == null) {
            return null;
        }
        PageDraft draft = pageDefineManager.getPageDraft(id);
        if (draft != null) {
            if (StringUtils.equals(applicationId, draft.getApplicationId()) && !Boolean.TRUE.equals(draft.isDeleted())) {
                return id;
            }
        } else {
            PageDefine published = pageDefineManager.getPageDefine(id);
            if (published != null && StringUtils.equals(applicationId, published.getApplicationId())
                    && !Boolean.TRUE.equals(published.isDeleted())) {
                return id;
            }
        }
        throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
            I18nSupport.getMessage("error.module.invalid_page_binding"));
    }

    @Override
    public List<ModuleInfo> listModulesByApp(String applicationId, boolean onlyInToolbar) {
        List<ModuleInfo> modules = moduleInfoDao.listModulesByApp(applicationId, onlyInToolbar);
        CollectionsOpt.sortAsTree(modules, CollectionsOpt.mapParentAndChild(
                ModuleInfo::getModuleId , ModuleInfo::getPreModuleId));
        return modules;
    }

    @Override
    public List<ModuleInfo> listSubModules(String moduleId, boolean onlyInToolbar) {
        List<ModuleInfo> result = new ArrayList<>();
        List<String> currentLevelIds = new ArrayList<>();
        currentLevelIds.add(moduleId);
        while (!currentLevelIds.isEmpty()) {
            List<ModuleInfo> children = moduleInfoDao.listSubModulesByParentIds(currentLevelIds, false);
            if (children == null || children.isEmpty()) {
                break;
            }
            currentLevelIds = new ArrayList<>();
            for (ModuleInfo child : children) {
                if (!onlyInToolbar || "T".equals(child.getIsInToolbar())) {
                    result.add(child);
                }
                currentLevelIds.add(child.getModuleId());
            }
        }
        CollectionsOpt.sortAsTree(result, CollectionsOpt.mapParentAndChild(
                ModuleInfo::getModuleId, ModuleInfo::getPreModuleId));
        return result;
    }

    @Override
    public void checkModuleDeveloper(String moduleId, String userCode) {
        ModuleInfo moduleInfo = moduleInfoDao.getObjectExcludeLazyById(moduleId);
        if(moduleInfo==null){
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID, I18nSupport.getMessage("error.604.module_not_found"));
        }

        ApplicationInfo applicationInfo = applicationInfoDao.getObjectExcludeLazyById(moduleInfo.getApplicationId());
        if (null == applicationInfo) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID, I18nSupport.getMessage("error.604.application_not_found"));
        }
        SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(), moduleInfo.getApplicationId(), userCode);
    }
}
