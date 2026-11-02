package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.engine.bizopt.logic.MapDataOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.Mockito.mockStatic;

class DataRowVariableTranslateTest {

    @Test
    void sqlWriteScalarFormulasReadExactInputRowKeysWithoutTemplatePrefix() {
        Map<String, Object> mapped = MapDataOperation.mapDataRow(
            ExpressionTestSupport.transform(),
            Map.of("id", 7, "name", "Alice", "updatedAt", "2026-10-25"), 0, 1,
            Map.of("id", "id", "name", "name", "updatedAt", "updatedAt",
                "wrongCase", "updated_at", "templatePrefix", "=id", "blank", "").entrySet());

        assertEquals(7, mapped.get("id"));
        assertEquals("Alice", mapped.get("name"));
        assertEquals("2026-10-25", mapped.get("updatedAt"));
        assertNull(mapped.get("wrongCase"));
        assertNull(mapped.get("templatePrefix"));
        assertEquals("", mapped.get("blank"));
    }

    @Test
    void sqlWriteTypedTemplateIsResolvedBeforeRowFormulaAndConstantWrapperIsNotAFieldReference() {
        BizModel model = ExpressionTestSupport.bizModel();
        model.putDataSet("sourceId", 900);
        var transform = ExpressionTestSupport.transform(model);
        var node = ExpressionTestSupport.node(JSONObject.of("fieldMap", JSONObject.of(
            "id", JSONObject.of("__type__", "template", "value", "=sourceId"),
            "unsupported", JSONObject.of("__type__", "constant", "value", "id"))));
        Map<String, String> formulas = OptNodeParamUtil.getStringMapParam(node, transform, "fieldMap");

        assertEquals("900", formulas.get("id"));
        assertEquals(JSONObject.of("__type__", "constant", "value", "id"),
            JSONObject.parseObject(formulas.get("unsupported")));
        for (int rowId : List.of(7, 8)) {
            Map<String, Object> mapped = MapDataOperation.mapDataRow(transform,
                Map.of("id", rowId), 0, 1, Map.of("id", formulas.get("id")).entrySet());
            assertEquals(900L, mapped.get("id"));
        }
    }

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
