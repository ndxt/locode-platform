package net.locode.platform.dde.engine.bizopt.logic;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import org.junit.jupiter.api.Test;

import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

class AssignmentPropertyTest {
    @Test void propertyAssignsToObjectAndPreservesOtherFields() throws Exception {
        Map<String,Object> row = new HashMap<>(Map.of("status","DRAFT","id","one"));
        execute(row, "property"); assertEquals("APPROVED",row.get("status")); assertEquals("one",row.get("id"));
    }
    @Test void propertyAssignsEachRowInCollection() throws Exception {
        List<Map<String,Object>> rows = List.of(new HashMap<>(Map.of("id","one")),new HashMap<>(Map.of("status","DRAFT")));
        execute(rows, "property"); for(var row:rows)assertEquals("APPROVED",row.get("status"));
    }
    @Test void deleteStillRemovesProperty() throws Exception {
        Map<String,Object> row = new HashMap<>(Map.of("status","DRAFT","id","one"));
        execute(row, "delete"); assertFalse(row.containsKey("status")); assertEquals("one",row.get("id"));
    }
    private static void execute(Object target, String type) throws Exception {
        BizModel model = new BizModel(); model.putDataSet("target",target);model.putDataSet("value","APPROVED");
        JSONObject params=JSONObject.of("targetData",JSONObject.of("__type__","leftValue","value","target"),"assignType",type,
            "property","status","data",JSONObject.of("__type__","variable","value","value"));
        assertEquals(0,new AssignmentOperation().runOpt(model,new OptNode(JSONObject.of("id","assign","type","assignment","callParams",params)),new DataOptContext(Locale.CHINA)).getCode());
    }
}
