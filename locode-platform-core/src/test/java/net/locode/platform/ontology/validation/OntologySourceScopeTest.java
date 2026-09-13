package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.ontology.service.OntologyAccess;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

class OntologySourceScopeTest {
    @Test
    void reusesLookupsWithinOneValidationButKeepsEveryDiagnosticAndRechecksNextTime() {
        OntologySourceScope validator = new OntologySourceScope();
        ApplicationDocumentManager documents = Mockito.mock(ApplicationDocumentManager.class);
        OptApiInfoDao apis = Mockito.mock(OptApiInfoDao.class);
        ReflectionTestUtils.setField(validator, "documents", documents);
        ReflectionTestUtils.setField(validator, "apis", apis);
        ReflectionTestUtils.setField(validator, "access", Mockito.mock(OntologyAccess.class));
        JSONObject definition = JSONObject.of("scope", JSONObject.of("applicationId", "app", "moduleId", "module"),
                "items", JSONArray.of(JSONObject.of("optApiId", "api"), JSONObject.of("startApiId", "api")));
        var diagnostics = validator.validate(definition);
        Assertions.assertEquals(2, diagnostics.size());
        Assertions.assertNotEquals(diagnostics.get(0).getPath(), diagnostics.get(1).getPath());
        Mockito.verify(apis, Mockito.times(1)).getObjectById("api");
        validator.validate(definition);
        Mockito.verify(apis, Mockito.times(2)).getObjectById("api");
    }
}
