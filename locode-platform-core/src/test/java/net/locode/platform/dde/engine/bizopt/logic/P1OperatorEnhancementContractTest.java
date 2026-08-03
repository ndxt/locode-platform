package net.locode.platform.dde.engine.bizopt.logic;

import net.locode.platform.dde.model.DataOptContext;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class P1OperatorEnhancementContractTest {

    @Test
    void mapNormalizeUsesOnlyTheBoundedFunctionVocabulary() {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("name", "  Alice ");
        row.put("label", "  A   B  ");
        row.put("amount", "12.50");
        Map<String, Object> rules = new LinkedHashMap<>();
        rules.put("name", "trim|lower");
        rules.put("label", "collapseWhitespace");
        rules.put("amount", "number");

        MapDataOperation.applyNormalize(row, rules);

        assertEquals("alice", row.get("name"));
        assertEquals("A B", row.get("label"));
        assertEquals("12.50", row.get("amount").toString());
        assertThrows(RuntimeException.class,
            () -> MapDataOperation.applyNormalize(row, Map.of("name", "script")));
    }

    @Test
    void treeBuilderDetectsCyclesAndHonorsDepth() {
        List<Map<String, Object>> rows = new ArrayList<>();
        rows.add(row(1, null));
        rows.add(row(2, 1));
        rows.add(row(3, 2));
        TreeRelationUtil.TreeResult result = TreeRelationUtil.build(rows,
            (parent, child) -> parent.get("id").equals(child.get("parentId")),
            "children", 2, 10);
        assertEquals(1, result.roots().size());
        assertEquals(3, result.flat().size());

        List<Map<String, Object>> cycle = List.of(row(1, 2), row(2, 1));
        assertThrows(RuntimeException.class, () -> TreeRelationUtil.build(cycle,
            (parent, child) -> parent.get("id").equals(child.get("parentId")),
            "children", -1, 10));
        assertThrows(RuntimeException.class, () -> TreeRelationUtil.build(rows,
            (parent, child) -> parent.get("id").equals(child.get("parentId")),
            "children", 1, 10));
    }

    @Test
    void profileReturnsARegularFieldDatasetWithBounds() {
        List<Map<String, Object>> rows = List.of(
            Map.of("name", "Alice", "amount", 10),
            Map.of("name", "", "amount", 20),
            Map.of("name", "Alice", "amount", 30));
        List<Map<String, Object>> result = StatisticOperation.profileDataset(rows,
            Map.of("sampleSize", 1, "maxRows", 2), new DataOptContext(Locale.CHINA));
        assertEquals(2, result.size());
        assertEquals("stat-profile-v1", result.get(0).get("algorithmVersion"));
    }

    @Test
    void profileTruncatesFieldsBeyondMaxFields() {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("f1", 1);
        row.put("f2", 2);
        row.put("f3", 3);
        row.put("f4", 4);
        row.put("f5", 5);
        row.put("f6", 6);
        DataOptContext context = new DataOptContext(Locale.CHINA);
        List<Map<String, Object>> result = StatisticOperation.profileDataset(
            List.of(row), Map.of("maxFields", 3), context);
        assertEquals(3, result.size(), "超过 maxFields 的字段应被截断");
        assertTrue(context.isCurrentTruncated(), "字段截断应标记 truncated");
    }

    private static Map<String, Object> row(int id, Integer parentId) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("id", id);
        row.put("parentId", parentId);
        return row;
    }
}
