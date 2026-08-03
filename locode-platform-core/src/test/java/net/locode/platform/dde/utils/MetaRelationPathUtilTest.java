package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaRelation;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.MetaDataCache;
import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * query/update relations 路径校验单元测试（工作流 C1）。
 *
 * <p>覆盖 {@link MetaRelationPathUtil} 的路径存在性、循环检测、深度/数量上限、写权限、
 * 归一化去重——这是 phase1-batch/审查报告最关注的新增 relations 能力的契约正确性。
 * 纯逻辑测试，不需数据库。
 */
class MetaRelationPathUtilTest {

    @Test
    void validSingleSegmentPathPasses() {
        MetaTable root = table("t_root", "N", relation("a", "t_child_a"));
        MetaTable childA = table("t_child_a", "N");
        assertDoesNotThrow(() ->
            MetaRelationPathUtil.validate(cacheOf(root, childA), "t_root", List.of("a")));
    }

    @Test
    void validNestedPathPasses() {
        MetaTable root = table("t_root", "N", relation("a", "t_child_a"));
        MetaTable childA = table("t_child_a", "N", relation("b", "t_child_b"));
        MetaTable childB = table("t_child_b", "N");
        assertDoesNotThrow(() ->
            MetaRelationPathUtil.validate(cacheOf(root, childA, childB), "t_root", List.of("a.b")));
    }

    @Test
    void nonExistentRelationThrows() {
        MetaTable root = table("t_root", "N");
        assertThrows(IllegalArgumentException.class,
            () -> MetaRelationPathUtil.validate(cacheOf(root), "t_root", List.of("missing")));
    }

    @Test
    void cyclicPathThrows() {
        MetaTable root = table("t_root", "N", relation("a", "t_child_a"));
        MetaTable childA = table("t_child_a", "N", relation("b", "t_child_b"));
        MetaTable childB = table("t_child_b", "N", relation("back", "t_root"));
        // root -> a -> child_a -> b -> child_b -> back -> root(循环)
        assertThrows(IllegalArgumentException.class,
            () -> MetaRelationPathUtil.validate(cacheOf(root, childA, childB), "t_root",
                List.of("a.b.back")));
    }

    @Test
    void depthOverMaxSegmentsThrows() {
        // 17 段路径，超过 MAX_SEGMENTS(16)；在校验关系存在性之前即拒绝
        String deep = String.join(".", java.util.Collections.nCopies(17, "a"));
        MetaTable root = table("t_root", "N", relation("a", "t_root"));
        assertThrows(IllegalArgumentException.class,
            () -> MetaRelationPathUtil.validate(cacheOf(root), "t_root", List.of(deep)));
    }

    @Test
    void pathCountOverMaxThrows() {
        // 65 条不同路径，超过 MAX_PATHS(64)，normalize 去重后仍超限
        List<String> many = new java.util.ArrayList<>();
        for (int i = 0; i < 65; i++) {
            many.add("p" + i);
        }
        assertThrows(IllegalArgumentException.class,
            () -> MetaRelationPathUtil.normalize(many));
    }

    @Test
    void writeModeRejectsReadOnlyChild() {
        MetaTable root = table("t_root", "N", relation("a", "t_child_a"));
        MetaTable childA = table("t_child_a", "R"); // 只读
        assertThrows(IllegalArgumentException.class,
            () -> MetaRelationPathUtil.validate(cacheOf(root, childA), "t_root",
                List.of("a"), true));
    }

    @Test
    void emptyPathThrows() {
        MetaTable root = table("t_root", "N");
        assertThrows(IllegalArgumentException.class,
            () -> MetaRelationPathUtil.validate(cacheOf(root), "t_root", List.of("")));
    }

    @Test
    void normalizeDeduplicatesAndSplitsComma() {
        List<String> normalized = MetaRelationPathUtil.normalize("a, b , a");
        assertEquals(List.of("a", "b"), normalized);
    }

    // ======================== 构造辅助 ========================

    private static MetaTable table(String tableId, String accessType, MetaRelation... relations) {
        MetaTable t = new MetaTable();
        t.setTableId(tableId);
        t.setTableName(tableId.toUpperCase());
        t.setTableLabelName(tableId);
        t.setAccessType(accessType);
        t.setRelations(List.of(relations));
        return t;
    }

    private static MetaRelation relation(String name, String childTableId) {
        MetaRelation r = new MetaRelation();
        r.setRelationName(name);
        r.setChildTableId(childTableId);
        JSONObject detail = new JSONObject();
        detail.put("parentPk", "childFk");
        r.setRelationDetail(detail);
        return r;
    }

    private static MetaDataCache cacheOf(MetaTable... tables) {
        Map<String, MetaTable> map = new HashMap<>();
        for (MetaTable t : tables) {
            map.put(t.getTableId(), t);
        }
        return new MetaDataCache() {
            @Override
            public DataService getDataService(String serviceId) {
                return null;
            }

            @Override
            public MetaTable getTableInfo(String tableId) {
                return map.get(tableId);
            }

            @Override
            public MetaTable getTableInfoWithRelations(String tableId) {
                return map.get(tableId);
            }

            @Override
            public MetaTable getTableInfoWithParents(String tableId) {
                return map.get(tableId);
            }

            @Override
            public MetaTable getTableInfoAll(String tableId) {
                return map.get(tableId);
            }

            @Override
            public void evictTableInfo(String tableId) {
            }

            @Override
            public void evictDataService(String serviceId) {
            }

            @Override
            public void evictAll() {
            }
        };
    }
}
