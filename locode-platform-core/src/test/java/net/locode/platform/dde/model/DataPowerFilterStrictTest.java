package net.locode.platform.dde.model;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.QueryAndNamedParams;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserRole;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.po.WorkGroup;
import net.locode.platform.system.service.CachedDataSupplier;
import org.junit.jupiter.api.Test;

import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 数据范围 strict 翻译语义测试：正常注入、变量缺失拒绝、漏锚点拒绝、
 * 表不匹配跳过（支持"表A全量、表B过滤"的多表语义）、对象校验三值。
 */
class DataPowerFilterStrictTest {

    private static final String TOP_UNIT = "T001";

    private DataPowerFilter filterWithUnit(String unitCode) {
        DataPowerFilter filter = new DataPowerFilter(TOP_UNIT);
        filter.addSourceData("topUnitCode", unitCode);
        return filter;
    }

    /** 正常注入：过滤表达式编译为锚点处的 and 片段，参数带注入命名空间前缀。 */
    @Test
    void translateQueryInjectsFilterAtAnchor() {
        DataPowerFilter filter = filterWithUnit("U001");
        QueryAndNamedParams qap = filter.translateQuery(
            "select * from dde_orders t where 1=1 {required dde_orders:t}",
            List.of("[dde_orders.unit_code] = {topUnitCode}"));
        assertNotNull(qap);
        assertTrue(qap.getQuery().contains("unit_code"), "翻译后应包含列名: " + qap.getQuery());
        assertEquals(1, qap.getParams().size());
        Map.Entry<String, Object> bound = qap.getParams().entrySet().iterator().next();
        assertTrue(bound.getKey().startsWith("__rs_"), "注入参数应带命名空间前缀: " + bound.getKey());
        assertEquals("U001", bound.getValue());
    }

    /** 变量取不到值：编译失败拒绝（fail-close），不返回半成品 SQL。 */
    @Test
    void translateQueryRejectsMissingVariable() {
        DataPowerFilter filter = new DataPowerFilter(TOP_UNIT);
        assertThrows(ObjectException.class, () -> filter.translateQuery(
            "select * from dde_orders t where 1=1 {required dde_orders:t}",
            List.of("[dde_orders.unit_code] = {topUnitCode}")));
    }

    /** 语句缺少锚点：配置了数据范围但 SQL 无挂载点，拒绝执行。 */
    @Test
    void translateQueryRejectsMissingAnchor() {
        DataPowerFilter filter = filterWithUnit("U001");
        assertThrows(ObjectException.class, () -> filter.translateQuery(
            "select * from dde_orders t where 1=1",
            List.of("[dde_orders.unit_code] = {topUnitCode}")));
    }

    /** 表不匹配 = 跳过该 filter；锚点上无任何适用 filter 视为配置错误拒绝。 */
    @Test
    void translateQueryRejectsAnchorWithoutApplicableFilter() {
        DataPowerFilter filter = filterWithUnit("U001");
        assertThrows(ObjectException.class, () -> filter.translateQuery(
            "select * from dde_orders t where 1=1 {required dde_orders:t}",
            List.of("[dde_users.unit_code] = {topUnitCode}")));
    }

    /** 多 filter：引用其他表的 filter 跳过，匹配当前表的 filter 正常注入。 */
    @Test
    void translateQuerySkipsFiltersOfOtherTables() {
        DataPowerFilter filter = filterWithUnit("U001");
        QueryAndNamedParams qap = filter.translateQuery(
            "select * from dde_orders t where 1=1 {required dde_orders:t}",
            List.of("[dde_users.unit_code] = {topUnitCode}", "[dde_orders.unit_code] = {topUnitCode}"));
        assertNotNull(qap);
        // 只有 dde_orders 的 filter 被注入，参数也只有一份
        assertEquals(1, qap.getParams().size());
    }

    /** 多锚点：锚点无适用 filter 时拒绝——每张需要过滤的表都必须有可用的 filter。 */
    @Test
    void translateQuerySupportsPerTableAnchors() {
        DataPowerFilter filter = filterWithUnit("U001");
        QueryAndNamedParams qap = filter.translateQuery(
            "select * from dde_orders o join dde_users u on o.created_by = u.user_code "
                + "where 1=1 {required dde_orders:o} {required dde_users:u}",
            List.of("[dde_orders.unit_code] = {topUnitCode}", "[dde_users.top_unit] = {topUnitCode}"));
        assertNotNull(qap);
        assertEquals(2, qap.getParams().size(), "两个锚点各注入一条 filter");
    }

    /** 对象校验：表匹配且值相等返回通过。 */
    @Test
    void checkObjectMatchesCurrentRow() {
        DataPowerFilter filter = filterWithUnit("U001");
        Map<String, Object> row = new HashMap<>();
        row.put("unit_code", "U001");
        assertTrue(filter.checkObject(row, "dde_orders",
            List.of("[dde_orders.unit_code] = {topUnitCode}")));
    }

    /** 对象校验：表不匹配的 filter 不适用（跳过），不能因此拒绝。 */
    @Test
    void checkObjectSkipsOtherTableFilters() {
        DataPowerFilter filter = filterWithUnit("U001");
        Map<String, Object> row = new HashMap<>();
        row.put("unit_code", "U001");
        assertTrue(filter.checkObject(row, "dde_orders",
            List.of("[dde_users.unit_code] = {topUnitCode}")),
            "引用其他表的 filter 应视为不适用，不得作为拒绝依据");
    }

    /** 对象校验：表匹配但值不等返回拒绝。 */
    @Test
    void checkObjectRejectsOutOfScopeRow() {
        DataPowerFilter filter = filterWithUnit("U001");
        Map<String, Object> row = new HashMap<>();
        row.put("unit_code", "U999");
        assertEquals(false, filter.checkObject(row, "dde_orders",
            List.of("[dde_orders.unit_code] = {topUnitCode}")));
    }

    // ======================== 集合变量与机构表达式（第二阶段增强） ========================

    private DataPowerFilter filterWithUnits(Set<String> units) {
        DataPowerFilter filter = new DataPowerFilter(TOP_UNIT);
        filter.addSourceData("userUnits", units);
        return filter;
    }

    /** 集合变量自动展开：{userUnits} 写在 in 的括号内，展开为 in 列表参数（不再是单参数绑定整个集合）。 */
    @Test
    void translateQueryExpandsCollectionVariableInList() {
        DataPowerFilter filter = filterWithUnits(new LinkedHashSet<>(List.of("U001", "U002")));
        QueryAndNamedParams qap = filter.translateQuery(
            "select * from dde_orders t where 1=1 {required dde_orders:t}",
            List.of("[dde_orders.unit_code] in ({userUnits})"));
        assertNotNull(qap);
        assertEquals(2, qap.getParams().size(), "集合应展开为两个参数: " + qap.getParams());
        Collection<Object> values = qap.getParams().values();
        assertTrue(values.contains("U001") && values.contains("U002"), "展开值: " + values);
    }

    /** 空集合：注入恒假条件（0=1），查空而非放开。 */
    @Test
    void translateQueryEmptyCollectionInjectsFalse() {
        DataPowerFilter filter = filterWithUnits(new HashSet<>());
        QueryAndNamedParams qap = filter.translateQuery(
            "select * from dde_orders t where 1=1 {required dde_orders:t}",
            List.of("[dde_orders.unit_code] in ({userUnits})"));
        assertNotNull(qap);
        assertTrue(qap.getQuery().contains("0=1"), "空集合应注入恒假: " + qap.getQuery());
    }

    /** 含 '-' 的普通变量名不被误判为机构表达式（前缀取不到集合值时走普通变量路径）。 */
    @Test
    void translateQueryKeepsDashedVariableAsPlainValue() {
        DataPowerFilter filter = new DataPowerFilter(TOP_UNIT);
        filter.addSourceData("my-key", "V1");
        QueryAndNamedParams qap = filter.translateQuery(
            "select * from dde_orders t where 1=1 {required dde_orders:t}",
            List.of("[dde_orders.unit_code] = {my-key}"));
        assertNotNull(qap);
        assertEquals(1, qap.getParams().size(), "普通变量应正常单值绑定: " + qap.getParams());
        assertEquals("V1", qap.getParams().values().iterator().next());
    }

    /** 机构表达式 {userUnits++}：本机构的全部下级（不含本机构），端到端求值并展开。 */
    @Test
    void translateQueryEvaluatesUnitSubordinatesExpression() {
        withUnitTree(() -> {
            DataPowerFilter filter = filterWithUnits(new LinkedHashSet<>(List.of("U001")));
            QueryAndNamedParams qap = filter.translateQuery(
                "select * from dde_orders t where 1=1 {required dde_orders:t}",
                List.of("[dde_orders.unit_code] in ({userUnits++})"));
            assertNotNull(qap);
            Collection<Object> values = qap.getParams().values();
            // U001 的下级：U101、U102，及 U101 的下级 U201；++ 不含本机构
            assertEquals(3, values.size(), "应展开全部下级: " + values);
            for (String unit : List.of("U101", "U102", "U201")) {
                assertTrue(values.contains(unit), "缺少下级机构 " + unit + ": " + values);
            }
        });
    }

    /** 机构表达式 {D(userUnits,userUnits++):别名}：本机构及全部下级（D 内逗号并集）。 */
    @Test
    void translateQueryEvaluatesUnitAndSubordinatesExpression() {
        withUnitTree(() -> {
            DataPowerFilter filter = filterWithUnits(new LinkedHashSet<>(List.of("U001")));
            QueryAndNamedParams qap = filter.translateQuery(
                "select * from dde_orders t where 1=1 {required dde_orders:t}",
                List.of("[dde_orders.unit_code] in ({D(userUnits,userUnits++):myUnits})"));
            assertNotNull(qap);
            Collection<Object> values = qap.getParams().values();
            assertEquals(4, values.size(), "应展开本机构及全部下级: " + values);
            for (String unit : List.of("U001", "U101", "U102", "U201")) {
                assertTrue(values.contains(unit), "缺少机构 " + unit + ": " + values);
            }
        });
    }

    /** {D(userUnits++):别名} 兼容写法：D 包装被剥离，与 {userUnits++} 等价（须带别名，裸写会被拆解）。 */
    @Test
    void translateQueryAcceptsDFunctionAliasForm() {
        withUnitTree(() -> {
            DataPowerFilter filter = filterWithUnits(new LinkedHashSet<>(List.of("U001")));
            QueryAndNamedParams qap = filter.translateQuery(
                "select * from dde_orders t where 1=1 {required dde_orders:t}",
                List.of("[dde_orders.unit_code] in ({D(userUnits++):myUnits})"));
            assertNotNull(qap);
            assertEquals(3, qap.getParams().size(), "D 包装形式应等价展开: " + qap.getParams());
        });
    }

    /** 对象校验 in 集合：字段值在集合内命中。 */
    @Test
    void checkObjectMatchesInCollection() {
        DataPowerFilter filter = filterWithUnits(new LinkedHashSet<>(List.of("U001", "U002")));
        Map<String, Object> row = new HashMap<>();
        row.put("unit_code", "U001");
        assertTrue(filter.checkObject(row, "dde_orders",
            List.of("[dde_orders.unit_code] in ({userUnits})")),
            "字段值在集合内应放行");
    }

    /** 对象校验 in 集合：字段值不在集合内拒绝。 */
    @Test
    void checkObjectRejectsNotInCollection() {
        DataPowerFilter filter = filterWithUnits(new LinkedHashSet<>(List.of("U001", "U002")));
        Map<String, Object> row = new HashMap<>();
        row.put("unit_code", "U999");
        assertEquals(false, filter.checkObject(row, "dde_orders",
            List.of("[dde_orders.unit_code] in ({userUnits})")),
            "字段值不在集合内应拒绝");
    }

    /** 对象校验 in 空集合：恒不匹配（false），与 SQL 端 0=1 语义一致。 */
    @Test
    void checkObjectEmptyCollectionAlwaysRejects() {
        DataPowerFilter filter = filterWithUnits(new HashSet<>());
        Map<String, Object> row = new HashMap<>();
        row.put("unit_code", "U001");
        assertEquals(false, filter.checkObject(row, "dde_orders",
            List.of("[dde_orders.unit_code] in ({userUnits})")),
            "空集合应恒不匹配");
    }

    /** 对象校验 in 集合（机构表达式）：下级机构内的字段值命中。 */
    @Test
    void checkObjectMatchesUnitExpressionCollection() {
        withUnitTree(() -> {
            DataPowerFilter filter = filterWithUnits(new LinkedHashSet<>(List.of("U001")));
            Map<String, Object> row = new HashMap<>();
            row.put("unit_code", "U201");
            assertTrue(filter.checkObject(row, "dde_orders",
                List.of("[dde_orders.unit_code] in ({userUnits++})")),
                "下级机构 U201 应在 userUnits++ 范围内");
        });
    }

    // ======================== 多表锚点与跨表表达式（放开单表约束） ========================

    /** 合并锚点声明多张表：单条表达式跨表引用锚点内的全部表时正常注入。 */
    @Test
    void translateQueryInjectsCrossTableFilterAtCombinedAnchor() {
        DataPowerFilter filter = filterWithUnit("U001");
        filter.addSourceData("state", "S1");
        QueryAndNamedParams qap = filter.translateQuery(
            "select o.*, c.name from dde_orders o join dde_customers c "
                + "on o.customer_id = c.customer_id where 1=1 {required dde_orders:o, dde_customers:c}",
            List.of("[dde_orders.unit_code] = {topUnitCode} and [dde_customers.state] = {state}"));
        assertNotNull(qap);
        assertTrue(qap.getQuery().contains("o.unit_code"), "应带订单表别名: " + qap.getQuery());
        assertTrue(qap.getQuery().contains("c.state"), "应带客户表别名: " + qap.getQuery());
        assertEquals(2, qap.getParams().size());
    }

    /** 合并锚点漏声明表达式引用的表：混合适用拒绝执行（fail-close），不是部分注入。 */
    @Test
    void translateQueryRejectsCrossTableFilterWithPartialAnchor() {
        DataPowerFilter filter = filterWithUnit("U001");
        filter.addSourceData("state", "S1");
        assertThrows(ObjectException.class, () -> filter.translateQuery(
            "select * from dde_orders o join dde_customers c "
                + "on o.customer_id = c.customer_id where 1=1 {required dde_orders:o}",
            List.of("[dde_orders.unit_code] = {topUnitCode} and [dde_customers.state] = {state}")),
            "锚点未声明 dde_customers 时跨表表达式应拒绝");
    }

    /** 表名大小写变体：锚点与表达式对同一物理表的大小写写法不同也能命中。 */
    @Test
    void translateQueryMatchesTableNameCaseInsensitive() {
        DataPowerFilter filter = filterWithUnit("U001");
        QueryAndNamedParams qap = filter.translateQuery(
            "select * from DDE_ORDERS t where 1=1 {required dde_orders:t}",
            List.of("[DDE_ORDERS.unit_code] = {topUnitCode}"));
        assertNotNull(qap);
        assertTrue(qap.getQuery().contains("t.unit_code"), "大小写变体应命中: " + qap.getQuery());
    }

    /** 锚点以 PO 类名书写：与表达式的物理表名驼峰互转后命中。 */
    @Test
    void translateQueryMatchesClassNameAnchor() {
        DataPowerFilter filter = filterWithUnit("U001");
        QueryAndNamedParams qap = filter.translateQuery(
            "select * from dde_orders t where 1=1 {required DdeOrders:t}",
            List.of("[dde_orders.unit_code] = {topUnitCode}"));
        assertNotNull(qap);
        assertTrue(qap.getQuery().contains("t.unit_code"), "类名锚点应命中物理表名: " + qap.getQuery());
    }

    /** 对象校验：跨表引用（部分指向当前对象所属表）无法在单对象上求值，拒绝而非跳过。 */
    @Test
    void checkObjectRejectsCrossTableReference() {
        DataPowerFilter filter = filterWithUnit("U001");
        Map<String, Object> row = new HashMap<>();
        row.put("unit_code", "U001");
        assertEquals(false, filter.checkObject(row, "dde_orders",
            List.of("[dde_orders.unit_code] = {topUnitCode} and [dde_customers.state] = 'S1'")),
            "跨表引用应按拒绝处理，不得静默跳过放开");
    }

    /** 单表严格编译：适用的表达式编译为 where 片段，多条之间取并集（or + 括号）。 */
    @Test
    void translateQueryFilterStrictSingleTableCompilesApplicableFilters() {
        DataPowerFilter filter = filterWithUnit("U001");
        QueryAndNamedParams qap = filter.translateQueryFilterStrictSingleTable("dde_orders",
            List.of("[dde_users.unit_code] = {topUnitCode}", "[dde_orders.unit_code] = {topUnitCode}"));
        assertNotNull(qap);
        assertTrue(qap.getQuery().startsWith("unit_code"), "单表无别名片段应以列名开头: " + qap.getQuery());
        assertEquals(1, qap.getParams().size());

        QueryAndNamedParams union = filter.translateQueryFilterStrictSingleTable("dde_orders",
            List.of("[dde_orders.unit_code] = {topUnitCode}", "[dde_orders.create_user] = {topUnitCode}"));
        assertNotNull(union);
        assertTrue(union.getQuery().startsWith("( ") && union.getQuery().contains(" or "),
            "多条应括号并集: " + union.getQuery());
    }

    /** 单表严格编译：全部不适用返回 null（表A全量、表B过滤），不抛异常。 */
    @Test
    void translateQueryFilterStrictSingleTableSkipsOtherTableFilters() {
        DataPowerFilter filter = filterWithUnit("U001");
        assertNull(filter.translateQueryFilterStrictSingleTable("dde_orders",
            List.of("[dde_users.unit_code] = {topUnitCode}")));
    }

    /** 单表严格编译：跨表引用（部分适用）拒绝执行，不静默丢弃。 */
    @Test
    void translateQueryFilterStrictSingleTableRejectsCrossTableFilter() {
        DataPowerFilter filter = filterWithUnit("U001");
        assertThrows(ObjectException.class, () -> filter.translateQueryFilterStrictSingleTable(
            "dde_orders",
            List.of("[dde_orders.unit_code] = {topUnitCode} and [dde_customers.state] = 'S1'")));
    }

    /** 单表严格编译：适用的表达式变量取不到值时拒绝执行（fail-close），不再静默放开。 */
    @Test
    void translateQueryFilterStrictSingleTableRejectsMissingVariable() {
        DataPowerFilter filter = new DataPowerFilter(TOP_UNIT);
        assertThrows(ObjectException.class, () -> filter.translateQueryFilterStrictSingleTable(
            "dde_orders", List.of("[dde_orders.unit_code] = {topUnitCode}")));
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
