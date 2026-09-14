package net.locode.platform.ontology.validation;

import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.ontology.binding.DdeOntologyBindingAdapter;
import net.locode.platform.ontology.binding.MetaTableOntologyBindingAdapter;
import net.locode.platform.ontology.binding.PageOntologyBindingAdapter;
import net.locode.platform.ontology.binding.WorkflowOntologyBindingAdapter;
import net.locode.platform.ontology.reverse.ReverseModelingManager;
import net.locode.platform.ontology.service.OntologyValidationService;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

class OntologyReverseDocumentsTest {
    @Test
    void multipleRequirementsRemainExplicitDocumentChoicesWithoutReadingBodies() {
        ReverseModelingManager manager = new ReverseModelingManager();
        ApplicationDocumentManager documents = Mockito.mock(ApplicationDocumentManager.class);
        ReflectionTestUtils.setField(manager, "documentManager", documents);
        ReflectionTestUtils.setField(manager, "applicationManager", Mockito.mock(ApplicationManager.class));
        ReflectionTestUtils.setField(manager, "tableAdapter", Mockito.mock(MetaTableOntologyBindingAdapter.class));
        ReflectionTestUtils.setField(manager, "workflowAdapter", Mockito.mock(WorkflowOntologyBindingAdapter.class));
        ReflectionTestUtils.setField(manager, "ddeAdapter", Mockito.mock(DdeOntologyBindingAdapter.class));
        ReflectionTestUtils.setField(manager, "pageAdapter", Mockito.mock(PageOntologyBindingAdapter.class));
        ReflectionTestUtils.setField(manager, "validationService", Mockito.mock(OntologyValidationService.class));
        ApplicationDocument first = new ApplicationDocument();
        first.setDocId("12345678901234567890123456789012");
        first.setDocName("First requirement");
        first.setDocContent("Body must not enter the inventory");
        ApplicationDocument second = new ApplicationDocument();
        second.setDocId("22345678901234567890123456789012");
        second.setDocName("Second requirement");
        Mockito.when(documents.listDocumentSummaries("app", null, "requirement"))
                .thenReturn(List.of(first, second));
        var preview = manager.buildWizardPreview("app", "app_common", "resource");
        var choices = preview.getJSONObject("inventories").getJSONArray("requirements");
        Assertions.assertEquals(2, choices.size());
        Assertions.assertEquals(first.getDocId(), choices.getJSONObject(0).getString("docId"));
        Assertions.assertFalse(preview.containsKey("requirementBackground"));
        Assertions.assertFalse(preview.toJSONString().contains(first.getDocContent()));
        Mockito.verify(documents).listDocumentSummaries("app", null, "requirement");
        Mockito.verifyNoMoreInteractions(documents);
    }
}
