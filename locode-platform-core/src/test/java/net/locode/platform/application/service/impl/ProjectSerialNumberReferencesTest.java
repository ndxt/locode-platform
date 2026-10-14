package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.lang.reflect.InvocationTargetException;
import java.util.List;

class ProjectSerialNumberReferencesTest {
    private static SnapshotDefinition api(Object database, String operation) {
        JSONObject config = JSONObject.of("databaseId", database, "optTye", operation, "serialTable", "LOCODE_OPT_NUMBER_POOL");
        JSONObject backend = JSONObject.of("nodes", JSONArray.of(JSONObject.of("type", "serialNumber", "callParams", config)));
        JSONObject editor = JSONObject.of("type", "api-gateway", "nodes", JSONArray.of(JSONObject.of("kind", "serial-number", "config", config)));
        return new SnapshotDefinition("api",JSONObject.of("optApiId","serial-api"),"DRAFT","0","api","PROJECT",
            JSONObject.of("optApiId","serial-api","dataOptDescJson",backend,"schemaProps",JSONObject.of("gatewayEditorDocument",editor)));
    }
    @Test void resourceSerialNumberHasDatabaseDependencyWithWriteAccessInBothGraphs() {
        SnapshotDefinition definition=api("business-db","new"); String baseline=definition.body().toJSONString();
        var references=ProjectSnapshotReferences.extract(definition);
        Assertions.assertEquals(2,references.size());
        for(var reference:references) {
            Assertions.assertEquals("service",reference.kind());
            Assertions.assertEquals("business-db",reference.sourceKey().getString("serviceId"));
            Assertions.assertEquals("D",ProjectSnapshotReferences.requiredServiceType(definition,reference));
            Assertions.assertEquals("W",ProjectSnapshotReferences.requiredResourceAccess(definition,reference));
        }
        Assertions.assertEquals(baseline,definition.body().toJSONString());
    }
    @Test void previewCanUseReadAccessAndDefaultModeAddsNoDependency() {
        SnapshotDefinition preview=api("business-db","view");
        for(var reference:ProjectSnapshotReferences.extract(preview))
            Assertions.assertEquals("R",ProjectSnapshotReferences.requiredResourceAccess(preview,reference));
        for(Object database:new Object[]{null,""}) Assertions.assertTrue(ProjectSnapshotReferences.extract(api(database,"new")).isEmpty());
    }
    @Test void dynamicResourceReferenceRemainsExplicitlyUnresolvedForImport() {
        SnapshotDefinition definition=api(JSONObject.of("__type__","template","value","${database}"),"new");
        String baseline=definition.body().toJSONString(); JSONArray diagnostics=new JSONArray();
        Assertions.assertTrue(ProjectSnapshotReferences.extractForImport(definition,diagnostics).isEmpty());
        Assertions.assertEquals(2,diagnostics.size());
        Assertions.assertEquals(baseline,definition.body().toJSONString());
    }
    public static void main(String[] args) throws Exception {
        int passed=0;
        for(var method:ProjectSerialNumberReferencesTest.class.getDeclaredMethods()) {
            if(method.getAnnotation(Test.class)==null)continue;
            try{method.invoke(new ProjectSerialNumberReferencesTest());passed++;System.out.println("PASS "+method.getName());}
            catch(InvocationTargetException failure){throw new AssertionError(method.getName(),failure.getCause());}
        }
        System.out.println("REFERENCE_TESTS="+passed);
    }
}
