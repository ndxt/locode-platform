package net.locode.platform.dde.utils;

import net.locode.platform.dde.engine.bizopt.logic.MapDataOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mockStatic;

class DataRowVariableTranslateTest {

    @Test
    void rowTranslatorForwardsTenantAndLanguageToRootModel() {
        BizModel bizModel = ExpressionTestSupport.bizModel();
        DataRowVariableTranslate translate = new DataRowVariableTranslate(
                new BizModelJSONTransform(bizModel), Map.of("name", "row"), 0, 1);

        assertEquals("T0000001", translate.getVarValue("__topUnit"));
        assertEquals("zh_CN", translate.getVarValue(ConstValueRepo.REQUEST_LOCAL_LANG));
    }

    @Test
    void groupTranslatorForwardsTenantAndLanguageToRootModel() {
        BizModel bizModel = ExpressionTestSupport.bizModel();
        DataRowGroupVariableTranslate translate = new DataRowGroupVariableTranslate(
                new BizModelJSONTransform(bizModel), List.of(Map.of("name", "row")));
        translate.setOffset(0);
        translate.setLength(1);
        translate.setCurrentPos(0);

        assertEquals("T0000001", translate.getVarValue("__topUnit"));
        assertEquals("zh_CN", translate.getVarValue(ConstValueRepo.REQUEST_LOCAL_LANG));
    }

    @Test
    void mapExpressionDictUsesTenantAndLanguageFromRootModel() {
        try (MockedStatic<CodeRepositoryUtil> repository = mockStatic(CodeRepositoryUtil.class)) {
            repository.when(() -> CodeRepositoryUtil.getValue(
                    "T0000001", "OrderStatus", "A", "zh_CN", null))
                .thenReturn("已生效");

            Map<String, Object> mapped = MapDataOperation.mapDataRow(
                new BizModelJSONTransform(ExpressionTestSupport.bizModel()),
                Map.of("status", "A"), 0, 1,
                Map.of("statusDesc", "dict('OrderStatus', status)").entrySet());

            assertEquals("已生效", mapped.get("statusDesc"));
        }
    }
}
