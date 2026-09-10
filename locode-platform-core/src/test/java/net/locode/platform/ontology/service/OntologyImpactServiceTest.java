package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.ontology.dao.OntologyDependencyDao;
import net.locode.platform.ontology.po.OntologyDependency;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class OntologyImpactServiceTest {

    @Test
    void aggregatesProjectionAndImplementationDownstream() {
        OntologyDependencyDao dao = mock(OntologyDependencyDao.class);
        OntologyImpactService service = new OntologyImpactService();
        ReflectionTestUtils.setField(service, "dependencyDao", dao);
        var definitions = mock(net.locode.platform.ontology.dao.OntologyDefineDao.class);
        var definition = new net.locode.platform.ontology.po.OntologyDefine();
        definition.setVersion(2);
        definition.setOntologyId("order-center");
        when(definitions.getLatestPublished("order-center")).thenReturn(definition);
        ReflectionTestUtils.setField(service, "ontologyDefineDao", definitions);
        ReflectionTestUtils.setField(service, "access", mock(OntologyAccess.class));

        OntologyDependency propertyImpact = dependency("property", "order.status",
                "column", "T_ORDER.STATUS", "source");
        OntologyDependency pageDependency = dependency("projection", "order",
                "page", "PAGE_ORDER", "projection");
        OntologyDependency actionDependency = dependency("projection", "order",
                "action", "order.approve", "projection");
        OntologyDependency apiDependency = dependency("action", "order.approve",
                "dde-api", "API_APPROVE", "implementation");

        when(dao.listByTarget("order-center", 2, "column", "T_ORDER.STATUS")).thenReturn(List.of(propertyImpact));
        when(dao.listByFrom("order-center", 2, "property", "order.status")).thenReturn(List.of());
        when(dao.listByTarget("order-center", 2, "property", "order.status")).thenReturn(List.of());
        when(dao.listByFrom("order-center", 2, "projection", "order"))
                .thenReturn(List.of(pageDependency, actionDependency));
        when(dao.listByFrom("order-center", 2, "action", "order.approve")).thenReturn(List.of(apiDependency));
        when(dao.listByTarget("order-center", 2, "action", "order.approve")).thenReturn(List.of());

        JSONObject result = service.analyzeSource("order-center", "column", "T_ORDER.STATUS");

        assertEquals(1, result.getIntValue("impactCount"));
        assertEquals(2, result.getJSONArray("downstream").size());
        assertTrue(result.getJSONArray("suggestedPublishOrder").stream()
                .map(item -> ((JSONObject) item).getString("stage"))
                .anyMatch("implementation"::equals));
    }

    private OntologyDependency dependency(String fromType, String fromId,
                                          String toType, String toId, String kind) {
        OntologyDependency row = new OntologyDependency();
        row.setOntologyId("order-center");
        row.setVersion(2);
        row.setFromType(fromType);
        row.setFromId(fromId);
        row.setToType(toType);
        row.setToId(toId);
        row.setDependencyKind(kind);
        row.setVerificationState("verified");
        return row;
    }
}
