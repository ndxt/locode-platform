package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.ontology.validation.OntologyActionParameters;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

class OntologyActionParametersTest {
    private JSONObject action(String type) {
        return JSONObject.of("parameters", JSONArray.of(JSONObject.of("id", "value", "type", type, "required", true)));
    }

    @Test
    void rejectsMissingUnknownAndRawExecutionFieldsWithoutReturningTheirValues() {
        var missing = OntologyActionParameters.validate(new JSONObject(), action("string"), new JSONObject());
        Assertions.assertEquals(1, missing.size());
        var unknown = OntologyActionParameters.validate(new JSONObject(), action("string"),
                JSONObject.of("value", "ok", "rawSql", "secret-sql", "unknown", "secret-value"));
        Assertions.assertEquals(2, unknown.size());
        Assertions.assertFalse(JSONObject.toJSONString(unknown).contains("secret"));
        JSONObject rawAction = JSONObject.of("parameters", JSONArray.of(JSONObject.of("id", "rawSql", "type", "string")));
        Assertions.assertFalse(OntologyActionParameters.validate(new JSONObject(), rawAction, JSONObject.of("rawSql", "select 1")).isEmpty());
    }

    @Test
    void numericAndBooleanTypesAreNotCoerced() {
        Assertions.assertTrue(OntologyActionParameters.validate(new JSONObject(), action("money"), JSONObject.of("value", new BigDecimal("2.50"))).isEmpty());
        Assertions.assertFalse(OntologyActionParameters.validate(new JSONObject(), action("integer"), JSONObject.of("value", 2.5)).isEmpty());
        Assertions.assertTrue(OntologyActionParameters.validate(new JSONObject(), action("integer"), JSONObject.of("value", new BigDecimal("2.00"))).isEmpty());
        Assertions.assertFalse(OntologyActionParameters.validate(new JSONObject(), action("number"), JSONObject.of("value", "2.5")).isEmpty());
        Assertions.assertFalse(OntologyActionParameters.validate(new JSONObject(), action("boolean"), JSONObject.of("value", "false")).isEmpty());
        Assertions.assertTrue(OntologyActionParameters.validate(new JSONObject(), action("boolean"), JSONObject.of("value", false)).isEmpty());
    }

    @Test
    void enumsAndDatesAreValidatedAgainstTheirDeclarations() {
        JSONObject action = action("enum");
        action.getJSONArray("parameters").getJSONObject(0).put("enumRef", "decision");
        JSONObject definition = JSONObject.of("valueTypes", JSONArray.of(JSONObject.of("id", "decision", "values",
                JSONArray.of(JSONObject.of("id", "agree"), JSONObject.of("id", "reject")))));
        Assertions.assertTrue(OntologyActionParameters.validate(definition, action, JSONObject.of("value", "reject")).isEmpty());
        Assertions.assertFalse(OntologyActionParameters.validate(definition, action, JSONObject.of("value", "approve-all")).isEmpty());
        Assertions.assertFalse(OntologyActionParameters.validate(new JSONObject(), action, JSONObject.of("value", "agree")).isEmpty());
        Assertions.assertFalse(OntologyActionParameters.validate(definition, action("date"), JSONObject.of("value", "2026-02-30")).isEmpty());
        Assertions.assertTrue(OntologyActionParameters.validate(definition, action("datetime"), JSONObject.of("value", "2026-09-11T10:00:00+08:00")).isEmpty());
    }

    @Test
    void expressionLikeTextStaysLiteralAndInputIsNotMutated() {
        JSONObject input = JSONObject.of("value", "${secret[0].password}");
        String before = input.toJSONString();
        Assertions.assertTrue(OntologyActionParameters.validate(new JSONObject(), action("string"), input).isEmpty());
        Assertions.assertEquals(before, input.toJSONString());
    }
}
