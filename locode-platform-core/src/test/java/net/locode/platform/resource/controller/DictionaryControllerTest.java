package net.locode.platform.resource.controller;

import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.resource.po.DataCatalog;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.resource.service.DictionaryManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class DictionaryControllerTest {

    @Mock
    private DictionaryManager dictionaryManager;

    private DictionaryController controller;

    @BeforeEach
    void setUp() {
        controller = new DictionaryController();
        ReflectionTestUtils.setField(controller, "dictionaryManager", dictionaryManager);
    }

    @Test
    void treeDictionaryUsesParentCodeInsteadOfExtraCode() {
        DataCatalog catalog = new DataCatalog();
        catalog.setCatalogCode("attendanceType");
        catalog.setCatalogType("T");
        catalog.setTopUnit(ConstValueRepo.SYSTEM_TENANT_TOP_UNIT);
        when(dictionaryManager.getDataCatalog("attendanceType")).thenReturn(catalog);

        DataDictionary root = dictionary("TYPE_Q", null, "business-root");
        DataDictionary child = dictionary("S", "TYPE_Q", "leave-category");
        DataDictionary grandchild = dictionary("S1", "S", "sick-leave");
        DataDictionary unrelated = dictionary("TYPE_J", null, "overtime-root");
        List<DataDictionary> rows = new ArrayList<>(
                List.of(child, unrelated, grandchild, root));
        when(dictionaryManager.listDataDictionaries(anyMap())).thenReturn(rows);

        List<DataDictionary> result = controller.getDataDictionaryDetail(
                "attendanceType", new MockHttpServletRequest());

        assertTrue(result.indexOf(root) < result.indexOf(child));
        assertTrue(result.indexOf(child) < result.indexOf(grandchild));
    }

    private static DataDictionary dictionary(String dataCode, String parentCode,
                                             String extraCode) {
        DataDictionary dictionary = new DataDictionary();
        dictionary.setCatalogCode("attendanceType");
        dictionary.setDataCode(dataCode);
        dictionary.setParentCode(parentCode);
        dictionary.setExtraCode(extraCode);
        return dictionary;
    }
}
