package net.locode.platform.dde.model;

import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.QueryAndNamedParams;
import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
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
}
