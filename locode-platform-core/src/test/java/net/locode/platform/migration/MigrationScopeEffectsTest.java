package net.locode.platform.migration;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.migration.dto.MigrationObjectType;
import net.locode.platform.migration.service.MigrationEffects;
import net.locode.platform.migration.service.MigrationNativeAdapter;
import net.locode.platform.migration.service.MigrationProjection;
import net.locode.platform.migration.service.MigrationScope;
import org.junit.jupiter.api.Test;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

class MigrationScopeEffectsTest {
    private JSONObject row(String id, String key, String state, String... dependencies) {
        return JSONObject.of("id", id, "version", 1, "state", state, "data", JSONObject.of("objectType", "DICTIONARY", "sourceKey", key, "targetKey", key, "active", true,
                "source", JSONObject.of("dataValue", id), "patch", JSONObject.of("dataValue", id), "dependencies", List.of(dependencies)));
    }
    private String mapping(String key) { return MigrationProjection.mappingKey(MigrationObjectType.DICTIONARY, key); }
    @Test void fullCatalogIsIndependentOfPaginationAndEmptySelectionIsRejected() {
        List<JSONObject> rows = new ArrayList<>();
        for (int i=0; i<3000; i++) rows.add(row("row"+i, MigrationNativeAdapter.key("NATION", "n"+i), "NEW"));
        MigrationEffects.decorate(rows, false);
        JSONObject scope = JSONObject.of("kind", "FILTER", "stageId", 1, "filter", JSONObject.of("catalogKeys", List.of(MigrationNativeAdapter.key("DICTIONARY", "NATION"))));
        assertEquals(3000, MigrationScope.resolve(rows, scope, Map.of(), false).directIds().size());
        assertThrows(RuntimeException.class, () -> MigrationScope.select(rows, JSONObject.of("kind", "ITEMS", "itemIds", List.of())));
        assertThrows(RuntimeException.class, () -> MigrationScope.select(List.of(), JSONObject.of("kind", "FILTER", "stageId", 1, "filter", JSONObject.of("sql", "anything"))));
    }
    @Test void childIncludesOnlyCatalogAndAncestorsAndInactiveParentBlocks() {
        String c=MigrationNativeAdapter.key("C"), p=MigrationNativeAdapter.key("C","p"), leaf=MigrationNativeAdapter.key("C","leaf");
        JSONObject catalog=row("catalog",c,"NEW"), parent=row("parent",p,"NEW",mapping(c)), child=row("child",leaf,"NEW",mapping(p),mapping(c)), sibling=row("sibling",MigrationNativeAdapter.key("C","other"),"NEW",mapping(c));
        JSONObject scope=JSONObject.of("kind","ITEMS","itemIds",List.of("child"));
        List<JSONObject> all=List.of(child,sibling,catalog,parent);
        var plan=MigrationScope.resolve(all,scope,Map.of(),false);
        assertEquals(Set.of("catalog","parent","child"),new HashSet<>(plan.rows().stream().map(r->r.getString("id")).toList()));
        assertEquals(Set.of("child"),plan.directIds()); assertTrue(plan.blocked().isEmpty());
        parent.getJSONObject("data").put("active",false);
        assertEquals("INACTIVE_DEPENDENCY",MigrationScope.resolve(all,scope,Map.of(),false).blocked().get("child"));
        assertTrue(MigrationScope.resolve(all,scope,Map.of(),true).blocked().isEmpty());
        Map<String,JSONObject> completed=Map.of(mapping(p),JSONObject.of("data",JSONObject.of("planned",false)),mapping(c),JSONObject.of("data",JSONObject.of("planned",false)));
        assertEquals(1,MigrationScope.resolve(all,scope,completed,false).rows().size());
    }
    @Test void expectedValuesUsePatchAndProtectTargetWhileActualFailureHasNoAfter() {
        JSONObject add=row("add",MigrationNativeAdapter.key("C","a"),"NEW");
        JSONObject update=row("upd",MigrationNativeAdapter.key("C","b"),"UPDATE");
        update.getJSONObject("data").put("target",JSONObject.of("dataValue","old","extra","keep"));
        JSONObject preserve=row("preserve",MigrationNativeAdapter.key("C","c"),"TARGET_PRESERVED");
        preserve.getJSONObject("data").put("target",JSONObject.of("dataValue","target edit"));
        JSONObject conflict=row("conflict",MigrationNativeAdapter.key("C","d"),"CONFLICT");
        var rows=MigrationEffects.decorate(List.of(add,update,preserve,conflict),false);
        assertEquals("old", update.getJSONObject("data").getJSONObject("target").getString("dataValue"), "expected patches must not alter the actual target snapshot");
        assertEquals("keep",update.getJSONObject("data").getJSONObject("expectedAfter").getString("extra"));
        assertEquals("target edit",preserve.getJSONObject("data").getJSONObject("expectedAfter").getString("dataValue"));
        assertNull(conflict.getJSONObject("data").get("expectedAfter"));
        assertEquals("a",add.getJSONObject("data").getString("identityLabel"));
        JSONObject summary=MigrationEffects.summary(rows,false);
        assertEquals(1,summary.getJSONObject("actions").getIntValue("CREATE")); assertEquals(3,summary.getIntValue("expectedTarget"));
        JSONObject failed=JSONObject.of("state","FAILED","data",JSONObject.of("before",JSONObject.of("dataValue","old")));
        assertEquals("FAILED",MigrationEffects.action(failed,false)); assertNull(failed.getJSONObject("data").get("after"));
    }
    @Test void initialRelationIsCountedOnceWithItsUserAndNotAsALaterInsert() {
        JSONObject user = row("user", "U", "NEW"), relation = row("relation", "R", "NEW");
        user.getJSONObject("data").put("objectType", "USER"); user.getJSONObject("data").put("initialRelationKey", "R");
        relation.getJSONObject("data").put("objectType", "USER_UNIT"); relation.getJSONObject("data").put("extra", JSONObject.of("usercode", "U", "unitcode", "D"));
        MigrationEffects.decorate(List.of(user, relation), false);
        assertEquals("UNCHANGED", relation.getJSONObject("data").getString("action"));
        assertTrue(relation.getJSONObject("data").getBooleanValue("createdWithUser"));
        assertEquals(1, MigrationEffects.summary(List.of(relation), false).getIntValue("expectedTarget"));
        assertEquals(0, MigrationEffects.summary(List.of(relation), false).getJSONObject("actions").getIntValue("CREATE"));
    }

    @Test void displayNamesNeverReplaceExecutionCodesOrNativeProtectionFlags() {
        JSONObject root = row("root", "old-root", "EQUAL");
        root.getJSONObject("data").putAll(JSONObject.of("objectType", "UNIT", "targetKey", "root", "source", JSONObject.of("unitName", "厅机关"), "target", JSONObject.of("unitName", "目标厅机关")));
        JSONObject child = row("child", "old-child", "UPDATE");
        JSONObject source = JSONObject.of("unitName", "新处室", "parentUnit", "root", "unitType", "A");
        JSONObject target = JSONObject.of("unitName", "原处室", "parentUnit", "root", "unitType", "A", "_protected", true);
        child.getJSONObject("data").putAll(JSONObject.of("objectType", "UNIT", "targetKey", "child", "source", source, "target", target, "patch", JSONObject.of("unitName", "新处室")));
        JSONObject relation = row("relation", "old-relation", "NEW");
        relation.getJSONObject("data").putAll(JSONObject.of("objectType", "USER_UNIT", "source", JSONObject.of("userCode", "target-user", "unitCode", "root"), "patch", JSONObject.of("userCode", "target-user", "unitCode", "root"), "extra", JSONObject.of("usercode", "old-user", "unitcode", "old-root")));
        JSONObject user = row("user", "old-user", "EQUAL");
        user.getJSONObject("data").putAll(JSONObject.of("objectType", "USER", "targetKey", "target-user", "source", JSONObject.of("userName", "测试人员"), "target", JSONObject.of("userName", "测试人员")));
        List<JSONObject> rows = List.of(root, child, user, relation);
        for (int i = 0; i < 2; i++) {
            MigrationEffects.decorate(rows, false);
            assertEquals("root", source.getString("parentUnit"));
            assertEquals("root", target.getString("parentUnit"));
            assertEquals("原处室", target.getString("unitName"));
            assertTrue(target.getBooleanValue("_protected"));
            assertEquals("root", child.getJSONObject("data").getJSONObject("expectedAfter").getString("parentUnit"));
            assertEquals("目标厅机关", child.getJSONObject("data").getJSONObject("sourceDisplay").getString("parentUnit"));
            assertEquals("target-user", relation.getJSONObject("data").getJSONObject("source").getString("userCode"));
            assertEquals("root", relation.getJSONObject("data").getJSONObject("expectedAfter").getString("unitCode"));
            assertEquals("测试人员", relation.getJSONObject("data").getJSONObject("sourceDisplay").getString("userCode"));
            assertFalse(user.getJSONObject("data").getJSONObject("source").containsKey("initialRelations"));
            assertFalse(user.getJSONObject("data").getJSONObject("target").containsKey("initialRelations"));
        }
    }

}
