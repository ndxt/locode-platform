package net.locode.platform.dde.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.dde.po.OptDataScope;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.MetaDataManager;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserRole;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.WorkGroup;
import net.locode.platform.system.service.CachedDataSupplier;
import net.locode.platform.resource.po.DataDictionary;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;

/**
 * 数据范围过滤表达式保存时校验器测试：四层规则（基础 / 列引用 / 变量与占位符 / dry-run）。
 * 机构/人员表达式相关用例必须包在 withUnitTree 中执行（校验引擎触 CodeRepositoryCache
 * 静态缓存，裸单测 cachedDataSupplier 为 null 会 NPE）。
 */
class DataScopeExpressionValidatorTest {

    private MetaDataManager metaDataManager;
    private DataScopeExpressionValidator validator;

    @BeforeEach
    void setUp() {
        metaDataManager = Mockito.mock(MetaDataManager.class);
        // 默认元数据中搜不到表 = 物理表直写场景，放行；需要元数据命中的用例单独打桩
        Mockito.when(metaDataManager.listMetaTableByNameWithColumns(anyString())).thenReturn(List.of());
        validator = new DataScopeExpressionValidator(metaDataManager);
    }

    private OptDataScope scope(String filterCondition) {
        OptDataScope scope = new OptDataScope();
        scope.setModuleId("M001");
        scope.setScopeName("测试范围");
        scope.setFilterCondition(filterCondition);
        return scope;
    }

    private void assertRejected(String filterCondition) {
        ObjectException exception = assertThrows(ObjectException.class,
            () -> validator.validateFilterCondition(scope(filterCondition)));
        assertEquals(ObjectException.DATA_VALIDATE_ERROR, exception.getExceptionCode(),
            "拒绝时应抛 DATA_VALIDATE_ERROR：" + filterCondition);
    }

    private void assertAccepted(String filterCondition) {
        assertDoesNotThrow(() -> validator.validateFilterCondition(scope(filterCondition)),
            "合法表达式不应被拒：" + filterCondition);
    }

    // ======================== 基础层 ========================

    /** 空白表达式拒绝。 */
    @Test
    void blankConditionIsRejected() {
        assertRejected("   ");
        assertRejected(null);
    }

    /** 超过列宽 1024 拒绝。 */
    @Test
    void overlongConditionIsRejected() {
        assertRejected("[t0.f0] = 'a' or ".repeat(100));
    }

    /** 括号不配平拒绝（圆括号未闭合）。 */
    @Test
    void unbalancedParenthesisIsRejected() {
        assertRejected("[t0.f0] = 'a' and ([t0.f1] = 'b'");
    }

    /** 单引号字符串内的括号不参与配平，正常通过。 */
    @Test
    void bracketsInsideQuoteAreIgnored() {
        assertAccepted("[t0.f0] = 'a(b' and ([t0.f1] = 'c')");
    }

    /** 未闭合的列引用方括号拒绝。 */
    @Test
    void unclosedColumnBracketIsRejected() {
        assertRejected("[t0.f0 = 'a'");
    }

    // ======================== 列引用层 ========================

    /** 列引用必须含表名（[字段] 无点号非法）。 */
    @Test
    void columnReferenceWithoutTableIsRejected() {
        assertRejected("[unit_code] = {topUnitCode}");
    }

    /** 表在元数据中存在且字段命中（列名忽略大小写）→ 通过。 */
    @Test
    void columnExistsInMetadataIsAccepted() {
        Mockito.when(metaDataManager.listMetaTableByNameWithColumns("dde_orders"))
            .thenReturn(List.of(metaTable("dde_orders", "UNIT_CODE", "CREATE_USER")));
        assertAccepted("[dde_orders.unit_code] = {topUnitCode}");
        assertAccepted("[dde_orders.UNIT_CODE] = {topUnitCode}");
        assertAccepted("[dde_orders.create_user] = {currentUser.userCode}");
    }

    /** 表在元数据中存在但字段不存在 → 拒绝。 */
    @Test
    void columnMissingInMetadataIsRejected() {
        Mockito.when(metaDataManager.listMetaTableByNameWithColumns("dde_orders"))
            .thenReturn(List.of(metaTable("dde_orders", "UNIT_CODE")));
        assertRejected("[dde_orders.unit_code] = {topUnitCode} and [dde_orders.owner] = 'x'");
    }

    /** 属性名（propertyName 风格）命中也通过。 */
    @Test
    void columnReferenceByPropertyNameIsAccepted() {
        Mockito.when(metaDataManager.listMetaTableByNameWithColumns("dde_orders"))
            .thenReturn(List.of(metaTable("dde_orders", "UNIT_CODE")));
        assertAccepted("[dde_orders.unitCode] = {topUnitCode}");
    }

    /** 元数据外物理表（搜不到同名元数据表）放行。 */
    @Test
    void physicalTableOutsideMetadataIsAccepted() {
        assertAccepted("[dde_orders.unit_code] = {topUnitCode}");
    }

    /** 跨表表达式（引用多张表）：dry-run 以合并锚点编译，通过保存校验；
     *  运行时要求 SQL 锚点声明全部相关表（多表锚点），缺表由 strict 引擎拒绝。 */
    @Test
    void crossTableExpressionIsAccepted() {
        assertAccepted("[dde_orders.unit_code] = {topUnitCode} and [dde_customers.state] = {topUnitCode}");
    }

    /** 单表表达式与跨表表达式混写也无妨——本质只是引用表的数量不同。 */
    @Test
    void singleTableExpressionStillAcceptedBesideCrossTable() {
        assertAccepted("[dde_orders.unit_code] = {topUnitCode}");
        assertAccepted("[dde_orders.unit_code] in ({userUnits}) or [dde_orders.create_user] = {currentUser.userCode}");
    }

    // ======================== 变量层 ========================

    /** 内置单值变量正常通过。 */
    @Test
    void builtinScalarVariableIsAccepted() {
        assertAccepted("[t0.f0] = {topUnitCode}");
    }

    /** currentUser 属性路径：存在的属性通过，不存在的拒绝。 */
    @Test
    void currentUserPropertyPathIsChecked() {
        assertAccepted("[t0.f0] = {currentUser.userCode}");
        assertRejected("[t0.f0] = {currentUser.nonExistField}");
    }

    /** currentUser 是对象，裸引用拒绝。 */
    @Test
    void bareCurrentUserIsRejected() {
        assertRejected("[t0.f0] = {currentUser}");
    }

    /** 集合变量不支持属性路径（{userUnits.unitCode} 是文档明确禁止的写法）。 */
    @Test
    void collectionVariablePropertyPathIsRejected() {
        assertRejected("[t0.f0] in ({userUnits.unitCode})");
    }

    /** 未知变量放行（F_USER_APP_SET_UP 动态键、业务参数）。 */
    @Test
    void unknownVariableIsAccepted() {
        assertAccepted("[t0.f0] = {myCustomKey}");
        assertAccepted("[t0.f0] = {my-key}");
    }

    // ======================== 简写层（机构表达式） ========================

    /** 层级后缀简写：userUnits++ 合法；其他集合变量前缀拒绝。 */
    @Test
    void shorthandSuffixRules() {
        withUnitTree(() -> {
            assertAccepted("[t0.f0] in ({userUnits++})");
            assertAccepted("[t0.f0] in ({userUnits+2})");
            assertRejected("[t0.f0] in ({userRanks++})");
        });
    }

    /** 形似简写但后缀不合法（userUnits+abc）拒绝。 */
    @Test
    void malformedShorthandIsRejected() {
        withUnitTree(() -> assertRejected("[t0.f0] in ({userUnits+abc})"));
    }

    // ======================== DSL 层（函数式表达式） ========================

    /** 裸 {D(...)}（无 :别名）会被参数解析器拆碎，必须拒绝并提示。 */
    @Test
    void bareDExpressionWithoutAliasIsRejected() {
        assertRejected("[t0.f0] in ({D(userUnits,userUnits++)})");
    }

    /** 带别名的完整 DSL 通过（推荐写法与预设模板产物）。 */
    @Test
    void dExpressionWithAliasIsAccepted() {
        withUnitTree(() -> {
            assertAccepted("[t0.f0] in ({D(userUnits,userUnits++):myUnits})");
            assertAccepted("[t0.f0] in ({D(userUnits++):myUnits})");
        });
    }

    /** 数据性错误放行：DW("字面量") 在校验上下文（system 租户）无法核验机构词。 */
    @Test
    void dataDependentUnitWordErrorIsPassedThrough() {
        withUnitTree(() ->
            assertAccepted("[t0.f0] in ({D(userUnits,DW(\"销售部\")):myUnits})"));
    }

    /** 用户表达式（* 前缀）走用户侧引擎：带别名语法合法即通过。 */
    @Test
    void userExpressionWithAliasIsAccepted() {
        withUnitTree(() -> assertAccepted("[t0.f0] = {*U(C):x}"));
    }

    /** 引擎语法错误拒绝（未知函数）。 */
    @Test
    void engineSyntaxErrorIsRejected() {
        withUnitTree(() -> assertRejected("[t0.f0] = {X(userUnits):x}"));
    }

    // ======================== dry-run 与预设模板 ========================

    /** 四个预设模板产物端到端全部通过。 */
    @Test
    void allPresetTemplatesAreAccepted() {
        withUnitTree(() -> {
            assertAccepted("[dde_orders.create_user] = {currentUser.userCode}");
            assertAccepted("[dde_orders.unit_code] in ({userUnits})");
            assertAccepted("[dde_orders.unit_code] in ({D(userUnits,userUnits++):myUnits})");
            assertAccepted("[dde_orders.unit_code] in ({userUnits++})");
        });
    }

    /** 多占位符组合表达式整体编译通过。 */
    @Test
    void combinedExpressionIsAccepted() {
        withUnitTree(() -> assertAccepted(
            "[t0.f0] = {topUnitCode} and ([t0.f1] in ({userUnits}) or [t0.f2] = {currentUser.userCode})"));
    }

    /** null scope 放行（由其他路径处理）。 */
    @Test
    void nullScopeIsAccepted() {
        assertDoesNotThrow(() -> validator.validateFilterCondition(null));
    }

    // ======================== 辅助 ========================

    private static MetaTable metaTable(String tableName, String... columnNames) {
        MetaTable metaTable = new MetaTable();
        metaTable.setTableName(tableName);
        MetaColumn[] columns = new MetaColumn[columnNames.length];
        for (int i = 0; i < columnNames.length; i++) {
            MetaColumn column = new MetaColumn();
            column.setColumnName(columnNames[i]);
            columns[i] = column;
        }
        metaTable.setColumns(List.of(columns));
        return metaTable;
    }

    /**
     * 临时替换机构缓存数据源执行测试体，结束后还原并清缓存（避免污染其他用例的静态缓存）。
     * 机构树：U001 → {U101, U102}，U101 → U201。
     */
    private void withUnitTree(Runnable testBody) {
        CachedDataSupplier original = CodeRepositoryCache.cachedDataSupplier;
        CodeRepositoryCache.setCachedDataSupplier(new CachedDataSupplier() {
            @Override
            public List<UserInfo> listAllUsersByTenant(String topUnit) {
                return List.of();
            }

            @Override
            public List<UnitInfo> listAllUnitsByTenant(String topUnit) {
                // 可变列表：缓存装载时会做 sortAsTree 原地重排
                return CollectionsOpt.createList(unit("U001", null), unit("U101", "U001"),
                    unit("U102", "U001"), unit("U201", "U101"));
            }

            @Override
            public List<UserUnit> listUserUnitsByTenant(String topUnit) {
                return List.of();
            }

            @Override
            public List<DataDictionary> listDataDictionaries(String catalogCode) {
                return List.of();
            }

            @Override
            public List<UserRole> listRoleUsersByTenant(String topUnit, String roleCode) {
                return List.of();
            }

            @Override
            public JSONArray listUserRolesByTenant(String topUnit, String userCode) {
                return new JSONArray();
            }

            @Override
            public List<WorkGroup> listUserGroupsByTenant(String topUnit, String userCode) {
                return List.of();
            }

            @Override
            public List<String> listRoleCodesByApiId(String apiId) {
                return List.of();
            }

            @Override
            public boolean apiHasDataScopeConfigured(String apiId) {
                return false;
            }
        });
        try {
            testBody.run();
        } finally {
            CodeRepositoryCache.setCachedDataSupplier(original);
            CodeRepositoryCache.evictAllCache();
        }
    }

    private static UnitInfo unit(String unitCode, String parentUnit) {
        UnitInfo unit = new UnitInfo();
        unit.setUnitCode(unitCode);
        unit.setParentUnit(parentUnit == null ? "0" : parentUnit);
        // 有效机构标记：CodeRepositoryUtil.fetchSubUnits 只返回有效状态的机构
        unit.setUnitStatus(ConstValueRepo.DATA_VALID_STATUS_TRUE);
        return unit;
    }
}
