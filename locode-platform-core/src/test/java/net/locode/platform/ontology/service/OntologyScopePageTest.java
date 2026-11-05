package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.ontology.po.OntologyDefine;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

class OntologyScopePageTest {
    private OntologyDefine definition(String id) {
        OntologyDefine value = new OntologyDefine();
        value.setOntologyId(id);
        value.setVersion(2);
        value.setDependencyHash("source-" + id);
        value.setDefinitionJson(JSONObject.of("ontologyId", "semantic-" + id, "displayName", id));
        return value;
    }

    @Test
    void stablePagesRetainVersionsAndDoNotMutateAuthorizedList() {
        List<OntologyDefine> values = new ArrayList<>();
        for (int i = 0; i < 53; i++) values.add(definition(String.format("%03d", i)));
        Collections.reverse(values);
        JSONObject first = OntologyScopePage.build("app", "module", values, null, null);
        Assertions.assertEquals(50, first.getIntValue("returned"));
        Assertions.assertEquals(50, first.getIntValue("nextOffset"));
        Assertions.assertTrue(first.getBooleanValue("hasMore"));
        JSONObject next = OntologyScopePage.build("app", "module", values, 50, 50);
        Assertions.assertEquals(3, next.getIntValue("returned"));
        Assertions.assertFalse(next.getBooleanValue("hasMore"));
        Assertions.assertNull(next.get("nextOffset"));
        JSONObject item = next.getJSONArray("ontologies").getJSONObject(0);
        Assertions.assertEquals("050", item.getString("ontologyId"));
        Assertions.assertEquals(2, item.getIntValue("version"));
        Assertions.assertEquals("source-050", item.getJSONObject("sourceVersion").getString("dependencyHash"));
        Assertions.assertEquals("052", values.get(0).getOntologyId());
    }

    @Test
    void readsOnlyReturnedDefinitionsAndHandlesLargeOffsetWithoutOverflow() {
        OntologyDefine later = org.mockito.Mockito.spy(definition("b"));
        org.mockito.Mockito.doThrow(new AssertionError("Nonreturned definition must not be read"))
                .when(later).getDefinitionJson();
        Assertions.assertEquals(1, OntologyScopePage.build("app", "module", List.of(definition("a"), later), 0, 1).getIntValue("returned"));
        JSONObject page = OntologyScopePage.build("app", "module", List.of(later), Integer.MAX_VALUE, 200);
        Assertions.assertEquals(0, page.getIntValue("returned"));
        Assertions.assertNull(page.get("nextOffset"));
    }

    @Test
    void rejectsInvalidBoundsAndReturnsEmptyScope() {
        Assertions.assertThrows(ObjectException.class, () -> OntologyScopePage.build("a", "m", List.of(), -1, 1));
        for (int limit : new int[]{0, -1, 201}) {
            Assertions.assertThrows(ObjectException.class, () -> OntologyScopePage.build("a", "m", List.of(), 0, limit));
        }
        JSONObject empty = OntologyScopePage.build("a", "m", List.of(), null, null);
        Assertions.assertEquals(0, empty.getIntValue("total"));
        Assertions.assertFalse(empty.getBooleanValue("hasMore"));
    }
}
