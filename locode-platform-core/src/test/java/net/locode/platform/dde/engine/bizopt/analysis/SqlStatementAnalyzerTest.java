package net.locode.platform.dde.engine.bizopt.analysis;

import com.centit.support.database.utils.SqlAnalysisResult;
import com.centit.support.database.utils.SqlStatementAnalyzer;
import org.junit.jupiter.api.Test;

import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

/**
 * SqlStatementAnalyzer 的单元测试（纯计算，无数据库连接）。
 * 重点验证参数驱动 SQL 增强语法的识别与全展开，以及语句结构分析。
 */
class SqlStatementAnalyzerTest {

    @Test
    void simpleSelectWithParametersAndAggregate() {
        SqlAnalysisResult r = SqlStatementAnalyzer.analyze(
            "select a, b, count(*) as c from t1 where a = :p1 group by a order by a");
        assertTrue(r.isParseSuccess());
        assertEquals(SqlAnalysisResult.TYPE_SELECT, r.getStatementType());
        assertEquals(1, r.getSourceTables().size());
        assertEquals("t1", r.getSourceTables().get(0).getName());
        assertEquals(3, r.getColumns().size());
        assertTrue(r.getAggregates().contains("count"));
        assertTrue(r.getParameters().contains("p1"));
    }

    @Test
    void methodOneBracePlaceholderRemovedAndRecorded() {
        SqlAnalysisResult r = SqlStatementAnalyzer.analyze(
            "select t1.a from table1 t1 left join table2 t2 on t1.id = t2.id where 1=1 {table1:t1,table2:t2}");
        assertTrue(r.isParseSuccess());
        // 方法一占位符被识别为 brace 元素，记录表别名映射
        assertEquals(1, r.getParamDrivenElements().size());
        SqlAnalysisResult.ParamDrivenElement el = r.getParamDrivenElements().get(0);
        assertEquals(SqlAnalysisResult.ELEMENT_BRACE, el.getType());
        assertEquals("t1", el.getTableAlias().get("table1"));
        assertEquals("t2", el.getTableAlias().get("table2"));
        // 展开后的 SQL 不再含 {...}
        assertFalse(r.getResolvedSql().contains("{"));
        assertFalse(r.getResolvedSql().contains("}"));
    }

    @Test
    void methodTwoSquareBlockFullyExpanded() {
        SqlAnalysisResult r = SqlStatementAnalyzer.analyze(
            "select [(${p1} > 2 && p2 > 2)|c1,] c2 from t2 where 1=1 [p1,:p2| and c2 > :p2]");
        assertTrue(r.isParseSuccess());
        // 两个 [...] 条件块都被识别为 square 元素
        assertEquals(2, r.getParamDrivenElements().size());
        for (SqlAnalysisResult.ParamDrivenElement el : r.getParamDrivenElements()) {
            assertEquals(SqlAnalysisResult.ELEMENT_SQUARE, el.getType());
            assertTrue(el.getReferencedParams().contains("p1") || el.getReferencedParams().contains("p2"));
        }
        // 全展开：c1 片段并入字段，and c2 > :p2 并入 where
        assertEquals("select c1, c2 from t2 where 1=1 and c2 > :p2", r.getResolvedSql().trim());
        assertTrue(r.getParameters().contains("p1"));
        assertTrue(r.getParameters().contains("p2"));
    }

    @Test
    void insertSelectTargetsAndSources() {
        SqlAnalysisResult r = SqlStatementAnalyzer.analyze(
            "insert into t_target (a, b) select x, y from t_source where x = :k");
        assertTrue(r.isParseSuccess());
        assertEquals(SqlAnalysisResult.TYPE_INSERT, r.getStatementType());
        assertEquals("INSERT_SELECT", r.getSubType());
        assertTrue(r.getTargetTables().contains("t_target"));
        assertTrue(r.getSourceTables().stream().anyMatch(t -> "t_source".equals(t.getName())));
        assertTrue(r.getParameters().contains("k"));
    }

    @Test
    void updateTargetTable() {
        SqlAnalysisResult r = SqlStatementAnalyzer.analyze("update t set a = :v where id = :id");
        assertEquals(SqlAnalysisResult.TYPE_UPDATE, r.getStatementType());
        assertTrue(r.getTargetTables().contains("t"));
        assertTrue(r.getParameters().contains("v"));
        assertTrue(r.getParameters().contains("id"));
    }

    @Test
    void expandOnlyReturnsResolvedSql() {
        SqlAnalysisResult r = SqlStatementAnalyzer.expandParamsDrivenSql(
            "select a from t [:p1| where a = :p1]");
        assertTrue(r.isParseSuccess());
        assertEquals("select a from t where a = :p1", r.getResolvedSql().trim());
        assertEquals(1, r.getParamDrivenElements().size());
        assertTrue(r.getParameters().contains("p1"));
    }

    @Test
    void requiredBracePlaceholderMarked() {
        SqlAnalysisResult r = SqlStatementAnalyzer.analyze("select a from t1 where 1=1 {required t1:t1}");
        assertEquals(1, r.getParamDrivenElements().size());
        assertTrue(r.getParamDrivenElements().get(0).isRequired());
    }

    @Test
    void blankSqlProducesWarnings() {
        SqlAnalysisResult r = SqlStatementAnalyzer.analyze("");
        assertFalse(r.isParseSuccess());
        assertFalse(r.getWarnings().isEmpty());
    }

    @Test
    void setOfAllReferencedParams() {
        SqlAnalysisResult r = SqlStatementAnalyzer.analyze(
            "select a from t where a = :p1 [p2| and b = :p2]");
        Set<String> params = r.getParameters();
        assertTrue(params.contains("p1"));
        assertTrue(params.contains("p2"));
    }

    // ---- 阶段2 A3：parser 能力边界与"不可解析不伪造血缘"场景 ----

    @Test
    void deleteFromTargetTable() {
        SqlAnalysisResult r = SqlStatementAnalyzer.analyze("delete from orders where id = :i");
        assertEquals(SqlAnalysisResult.TYPE_DELETE, r.getStatementType());
        assertTrue(r.isParseSuccess());
        assertTrue(r.getTargetTables().contains("orders"), "delete from 的表应作为目标表");
        assertTrue(r.getParameters().contains("i"));
    }

    @Test
    void cteWithNamesCollectedAsSource() {
        SqlAnalysisResult r = SqlStatementAnalyzer.analyze(
            "with sales_cte as (select * from orders) select * from sales_cte");
        assertEquals(SqlAnalysisResult.TYPE_WITH, r.getStatementType());
        assertTrue(r.getSourceTables().stream().anyMatch(t -> "sales_cte".equals(t.getName())),
            "CTE 名应作为虚拟源表暴露，便于血缘追溯");
    }

    @Test
    void nestedSubqueryTablesResolved() {
        SqlAnalysisResult r = SqlStatementAnalyzer.analyze(
            "select a from (select b from inner_table) sub");
        assertTrue(r.getSourceTables().stream().anyMatch(t -> "inner_table".equals(t.getName())),
            "子查询内的表应被递归解析为源表");
    }

    @Test
    void updateFromRecordsSourceTable() {
        SqlAnalysisResult r = SqlStatementAnalyzer.analyze(
            "update t1 set a = 1 from t2 where b = :k");
        assertEquals(SqlAnalysisResult.TYPE_UPDATE, r.getStatementType());
        assertEquals("UPDATE_FROM", r.getSubType(), "update ... from 应识别为 UPDATE_FROM 子类型");
        assertTrue(r.getTargetTables().contains("t1"));
        assertTrue(r.getSourceTables().stream().anyMatch(t -> "t2".equals(t.getName())));
        assertTrue(r.getParameters().contains("k"));
    }

    @Test
    void mergeRecordsTargetAndSource() {
        SqlAnalysisResult r = SqlStatementAnalyzer.analyze(
            "merge into target_t using source_s on target_t.id = source_s.id "
                + "when matched then update set target_t.a = source_s.a");
        assertEquals(SqlAnalysisResult.TYPE_MERGE, r.getStatementType());
        assertTrue(r.getTargetTables().contains("target_t"), "merge into 的表应作为目标表");
        assertTrue(r.getSourceTables().stream().anyMatch(t -> "source_s".equals(t.getName())),
            "using 的表应作为源表");
    }

    @Test
    void starSelectDoesNotForgeConcreteColumns() {
        SqlAnalysisResult r = SqlStatementAnalyzer.analyze("select * from customer");
        assertTrue(r.getSourceTables().stream().anyMatch(t -> "customer".equals(t.getName())));
        assertTrue(r.getColumns().stream().noneMatch(c -> "customer".equals(c.getName())),
            "* 不可解析为具体列，不应伪造业务列名");
    }

    @Test
    void unrecognisedStatementDoesNotForgeLineage() {
        SqlAnalysisResult r = SqlStatementAnalyzer.analyze("explain analyze garbage");
        assertNotEquals(SqlAnalysisResult.TYPE_SELECT, r.getStatementType());
        assertTrue(r.getTargetTables().isEmpty(), "不可识别语句不应伪造目标表");
        assertTrue(r.getSourceTables().isEmpty(), "不可识别语句不应伪造源表");
        assertFalse(r.getWarnings().isEmpty(), "不可识别语句应写入警告");
    }

    // ---- 血缘完整性实证：CTE 内部表 / merge using 子查询源表 ----

    @Test
    void cteExposesInnerRealTables() {
        SqlAnalysisResult r = SqlStatementAnalyzer.analyze(
            "with sales_cte as (select * from orders) select * from sales_cte");
        assertTrue(r.getSourceTables().stream().anyMatch(t -> "orders".equals(t.getName())),
            "CTE 定义体内引用的真实表应作为源表暴露，血缘才完整");
    }

    @Test
    void mergeUsingSubqueryExposesSource() {
        SqlAnalysisResult r = SqlStatementAnalyzer.analyze(
            "merge into target_t using (select id from source_s) sub on target_t.id = sub.id "
                + "when matched then update set target_t.a = sub.id");
        assertTrue(r.getSourceTables().stream().anyMatch(t -> "source_s".equals(t.getName())),
            "merge using 子查询内的表应作为源表暴露");
    }
}
