package net.locode.platform.resource.service.impl;

import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.dictionary.OptionItem;
import net.locode.platform.framework.userunitengine.ObjectUserUnitTranslate;
import net.locode.platform.framework.userunitengine.SysUnitFilterEngine;
import net.locode.platform.framework.userunitengine.SysUserFilterEngine;
import net.locode.platform.resource.dao.RoleFormulaDao;
import net.locode.platform.resource.dto.OptionQueryRequest;
import net.locode.platform.resource.po.DataCatalog;
import net.locode.platform.resource.po.RoleFormula;
import net.locode.platform.resource.service.DictionaryManager;
import net.locode.platform.resource.service.OptionQueryManager;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.apache.commons.text.StringEscapeUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Service
@Transactional(readOnly = true)
public class OptionQueryManagerImpl implements OptionQueryManager {

    private static final Set<String> SOURCES = Set.of("dictionary", "unit", "user", "unitUser");
    private static final int DEFAULT_PAGE_SIZE = 50;
    private static final int MAX_PAGE_SIZE = 200;

    @Autowired
    private DictionaryManager dictionaryManager;

    @Autowired
    private RoleFormulaDao roleFormulaDao;

    @Override
    public PageQueryResult<OptionItem> queryOptions(String topUnit, String localLang,
                                                     OptionQueryRequest queryRequest) {
        if (queryRequest == null || !SOURCES.contains(queryRequest.getSource())) {
            throw validationError("选项来源仅支持 dictionary、unit、user、unitUser");
        }
        if (StringUtils.isBlank(topUnit)) {
            throw validationError("当前认证上下文未绑定租户");
        }
        if (StringUtils.isNoneBlank(queryRequest.getFormula(), queryRequest.getFormulaCode())) {
            throw validationError("formula 与 formulaCode 不能同时填写");
        }

        List<OptionItem> options = switch (queryRequest.getSource()) {
            case "dictionary" -> queryDictionary(topUnit, localLang, queryRequest);
            case "unit" -> queryUnits(topUnit, queryRequest);
            case "user", "unitUser" -> queryUsers(topUnit, queryRequest);
            default -> List.of();
        };

        String keyword = StringUtils.trimToNull(queryRequest.getKeyword());
        if (keyword != null) {
            String normalizedKeyword = keyword.toLowerCase(Locale.ROOT);
            options.removeIf(option -> !containsIgnoreCase(option.getValue(), normalizedKeyword)
                    && !containsIgnoreCase(option.getLabel(), normalizedKeyword));
        }
        return page(options, queryRequest.getPageNo(), queryRequest.getPageSize());
    }

    private List<OptionItem> queryDictionary(String topUnit, String localLang,
                                              OptionQueryRequest queryRequest) {
        if (StringUtils.isBlank(queryRequest.getCatalogCode())) {
            throw validationError("catalogCode 不能为空");
        }
        if (StringUtils.isNotBlank(queryRequest.getFormula())
                || StringUtils.isNotBlank(queryRequest.getFormulaCode())
                || StringUtils.isNotBlank(queryRequest.getUnitCode())
                || queryRequest.getIncludeSubUnits() != null
                || (queryRequest.getCalcParams() != null
                    && !queryRequest.getCalcParams().isEmpty())) {
            throw validationError("数据字典选项不支持机构或权限表达式过滤");
        }
        String catalogCode = queryRequest.getCatalogCode().trim();
        assertDictionaryAccessible(topUnit, catalogCode);
        Map<String, String> dictionary = CodeRepositoryUtil.getLabelValueMap(
                topUnit, catalogCode, localLang, false);
        if (dictionary == null || dictionary.isEmpty()) {
            return new ArrayList<>();
        }
        List<OptionItem> options = new ArrayList<>(dictionary.size());
        for (Map.Entry<String, String> entry : dictionary.entrySet()) {
            options.add(option(entry.getKey(), entry.getValue(), null));
        }
        options.sort(optionLabelComparator());
        return options;
    }

    private List<OptionItem> queryUnits(String topUnit, OptionQueryRequest queryRequest) {
        List<UnitInfo> allUnits = safeList(CodeRepositoryUtil.listAllUnits(topUnit));
        Map<String, UnitInfo> activeUnits = activeUnitMap(allUnits, topUnit);
        Set<String> unitScope = resolveUnitScope(
                activeUnits, queryRequest.getUnitCode(), Boolean.TRUE.equals(queryRequest.getIncludeSubUnits()));
        Set<String> formulaUnits = calculateFormulaCodes(topUnit, queryRequest, true);

        List<UnitInfo> units = new ArrayList<>();
        for (UnitInfo unit : activeUnits.values()) {
            if ((unitScope == null || unitScope.contains(unit.getUnitCode()))
                    && (formulaUnits == null || formulaUnits.contains(unit.getUnitCode()))) {
                units.add(unit);
            }
        }
        units.sort(unitComparator());
        List<OptionItem> options = new ArrayList<>(units.size());
        for (UnitInfo unit : units) {
            options.add(option(unit.getUnitCode(), unit.getUnitName(), unit.getParentUnit()));
        }
        return options;
    }

    private List<OptionItem> queryUsers(String topUnit, OptionQueryRequest queryRequest) {
        List<UnitInfo> allUnits = safeList(CodeRepositoryUtil.listAllUnits(topUnit));
        Map<String, UnitInfo> activeUnits = activeUnitMap(allUnits, topUnit);
        Set<String> unitScope = resolveUnitScope(
                activeUnits, queryRequest.getUnitCode(), Boolean.TRUE.equals(queryRequest.getIncludeSubUnits()));
        Set<String> formulaUsers = calculateFormulaCodes(topUnit, queryRequest, false);

        List<UserUnit> userUnits = safeList(CodeRepositoryUtil.listAllUserUnits(topUnit));
        userUnits.removeIf(userUnit -> !Strings.CS.equals(topUnit, userUnit.getTopUnit())
                || !activeUnits.containsKey(userUnit.getUnitCode())
                || (unitScope != null && !unitScope.contains(userUnit.getUnitCode())));
        userUnits.sort(userUnitComparator(activeUnits));

        Map<String, String> userGroups = new LinkedHashMap<>();
        for (UserUnit userUnit : userUnits) {
            userGroups.putIfAbsent(userUnit.getUserCode(), userUnit.getUnitCode());
        }

        List<UserInfo> users = new ArrayList<>();
        for (UserInfo user : safeList(CodeRepositoryUtil.listAllUsers(topUnit))) {
            if (!ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(user.getUserStatus())) {
                continue;
            }
            if (!userGroups.containsKey(user.getUserCode())) {
                continue;
            }
            if (formulaUsers != null && !formulaUsers.contains(user.getUserCode())) {
                continue;
            }
            users.add(user);
        }
        users.sort(userComparator(userGroups, activeUnits,
                "unitUser".equals(queryRequest.getSource())));

        List<OptionItem> options = new ArrayList<>(users.size());
        for (UserInfo user : users) {
            String group = "unitUser".equals(queryRequest.getSource())
                    ? userGroups.get(user.getUserCode()) : null;
            options.add(option(user.getUserCode(), user.getUserName(), group));
        }
        return options;
    }

    private Set<String> calculateFormulaCodes(String topUnit, OptionQueryRequest queryRequest,
                                               boolean unitFormula) {
        String formula = StringUtils.trimToNull(queryRequest.getFormula());
        if (StringUtils.isNotBlank(queryRequest.getFormulaCode())) {
            RoleFormula savedFormula = roleFormulaDao.getFormulaByCode(
                    topUnit, queryRequest.getFormulaCode().trim());
            if (savedFormula == null || StringUtils.isBlank(savedFormula.getRoleFormula())) {
                throw validationError("权限表达式不存在或不可用");
            }
            formula = savedFormula.getRoleFormula();
        }
        if (formula == null) {
            return null;
        }
        ObjectUserUnitTranslate translate = new ObjectUserUnitTranslate(queryRequest.getCalcParams());
        String decodedFormula = StringEscapeUtils.unescapeHtml4(formula);
        Set<String> result = unitFormula
                ? SysUnitFilterEngine.calcSystemUnitsByExp(decodedFormula, topUnit, null, translate)
                : SysUserFilterEngine.calcSystemOperators(decodedFormula, topUnit,
                        null, null, null, translate);
        return result == null ? Collections.emptySet() : result;
    }

    private void assertDictionaryAccessible(String topUnit, String catalogCode) {
        if (Strings.CS.equalsAny(catalogCode,
                CodeRepositoryUtil.USER_CODE_TAG, CodeRepositoryUtil.UNIT_CODE_TAG)) {
            return;
        }
        DataCatalog catalog = dictionaryManager.getDataCatalog(catalogCode);
        if (catalog == null) {
            catalog = dictionaryManager.getDataCatalog(mapTenantCatalogCode(topUnit, catalogCode));
        }
        if (catalog == null || !Strings.CS.equalsAny(catalog.getTopUnit(),
                topUnit, ConstValueRepo.SYSTEM_TENANT_TOP_UNIT)) {
            throw validationError("数据字典不存在或不属于当前租户");
        }
    }

    private static String mapTenantCatalogCode(String topUnit, String catalogCode) {
        if (ConstValueRepo.DATA_CATALOG_UNIT_TYPE.equals(catalogCode)) {
            return topUnit + ConstValueRepo.DATA_CATALOG_UNIT_TYPE_SUFFIX;
        }
        if (ConstValueRepo.DATA_CATALOG_RANK.equals(catalogCode)) {
            return topUnit + ConstValueRepo.DATA_CATALOG_RANK_SUFFIX;
        }
        if (ConstValueRepo.DATA_CATALOG_STATION.equals(catalogCode)) {
            return topUnit + ConstValueRepo.DATA_CATALOG_STATION_SUFFIX;
        }
        if (ConstValueRepo.DATA_CATALOG_POSTRANK.equals(catalogCode)) {
            return topUnit + ConstValueRepo.DATA_CATALOG_POSTRANK_SUFFIX;
        }
        if (ConstValueRepo.DATA_CATALOG_REL_TYPE.equals(catalogCode)) {
            return topUnit + ConstValueRepo.DATA_CATALOG_REL_TYPE_SUFFIX;
        }
        return catalogCode;
    }

    private static Map<String, UnitInfo> activeUnitMap(List<UnitInfo> units, String topUnit) {
        Map<String, UnitInfo> activeUnits = new LinkedHashMap<>();
        for (UnitInfo unit : units) {
            if (unit != null && Strings.CS.equals(topUnit, unit.getTopUnit())
                    && ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(unit.getUnitStatus())) {
                activeUnits.put(unit.getUnitCode(), unit);
            }
        }
        return activeUnits;
    }

    private static Set<String> resolveUnitScope(Map<String, UnitInfo> activeUnits, String unitCode,
                                                boolean includeSubUnits) {
        if (StringUtils.isBlank(unitCode)) {
            return null;
        }
        String normalizedUnitCode = unitCode.trim();
        if (!activeUnits.containsKey(normalizedUnitCode)) {
            throw validationError("限定机构不存在、不属于当前租户或已停用");
        }
        Set<String> scope = new LinkedHashSet<>();
        scope.add(normalizedUnitCode);
        if (!includeSubUnits) {
            return scope;
        }
        boolean changed;
        do {
            changed = false;
            for (UnitInfo unit : activeUnits.values()) {
                if (scope.contains(unit.getParentUnit()) && scope.add(unit.getUnitCode())) {
                    changed = true;
                }
            }
        } while (changed);
        return scope;
    }

    private static Comparator<UnitInfo> unitComparator() {
        return Comparator.comparing(UnitInfo::getUnitOrder,
                        Comparator.nullsLast(Long::compareTo))
                .thenComparing(UnitInfo::getUnitName,
                        Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER))
                .thenComparing(UnitInfo::getUnitCode,
                        Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER));
    }

    private static Comparator<UserInfo> userComparator(Map<String, String> userGroups,
                                                       Map<String, UnitInfo> units,
                                                       boolean groupFirst) {
        Comparator<UserInfo> comparator = Comparator.comparing(UserInfo::getUserOrder,
                Comparator.nullsLast(Integer::compareTo));
        if (groupFirst) {
            comparator = Comparator.comparing(
                    (UserInfo user) -> units.get(userGroups.get(user.getUserCode())),
                    Comparator.nullsLast(unitComparator())).thenComparing(comparator);
        }
        return comparator.thenComparing(UserInfo::getUserName,
                        Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER))
                .thenComparing(UserInfo::getUserCode,
                        Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER));
    }

    private static Comparator<UserUnit> userUnitComparator(Map<String, UnitInfo> units) {
        return Comparator.comparing((UserUnit userUnit) -> !"T".equals(userUnit.getRelType()))
                .thenComparing(userUnit -> units.get(userUnit.getUnitCode()),
                        Comparator.nullsLast(unitComparator()))
                .thenComparing(UserUnit::getUserOrder, Comparator.nullsLast(Long::compareTo))
                .thenComparing(UserUnit::getUserCode,
                        Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER));
    }

    private static Comparator<OptionItem> optionLabelComparator() {
        return Comparator.comparing(OptionItem::getLabel,
                        Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER))
                .thenComparing(OptionItem::getValue,
                        Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER));
    }

    private static OptionItem option(String value, String label, String group) {
        OptionItem item = new OptionItem();
        item.setValue(value);
        item.setLabel(label);
        item.setGroup(group);
        return item;
    }

    private static PageQueryResult<OptionItem> page(List<OptionItem> options,
                                                     Integer requestedPageNo,
                                                     Integer requestedPageSize) {
        int pageNo = requestedPageNo == null ? 1 : Math.max(1, requestedPageNo);
        int pageSize = requestedPageSize == null ? DEFAULT_PAGE_SIZE
                : Math.max(1, Math.min(MAX_PAGE_SIZE, requestedPageSize));
        int totalRows = options.size();
        long requestedFromIndex = ((long) pageNo - 1L) * pageSize;
        int fromIndex = requestedFromIndex >= totalRows ? totalRows : (int) requestedFromIndex;
        int toIndex = Math.min(totalRows, fromIndex + pageSize);
        PageDesc pageDesc = new PageDesc(pageNo, pageSize);
        pageDesc.setTotalRows(totalRows);
        return PageQueryResult.createResult(new ArrayList<>(options.subList(fromIndex, toIndex)), pageDesc);
    }

    private static boolean containsIgnoreCase(String value, String normalizedKeyword) {
        return value != null && value.toLowerCase(Locale.ROOT).contains(normalizedKeyword);
    }

    private static <T> List<T> safeList(List<T> list) {
        return list == null ? new ArrayList<>() : new ArrayList<>(list);
    }

    private static ObjectException validationError(String message) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, message);
    }
}
