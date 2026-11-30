package net.locode.platform.page.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.page.controller.PageController;
import net.locode.platform.page.dao.PageDefineDao;
import net.locode.platform.page.dao.PageDraftDao;
import net.locode.platform.page.po.PageDefine;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.page.service.PagePublicationDigest;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.function.Consumer;

class PageAssistantActionsTest {
    private final PageDraft draft = new PageDraft();
    private final OptApiInfo api = new OptApiInfo();
    private final ApplicationInfo app = new ApplicationInfo();
    private final PageDefineManagerImpl manager = new PageDefineManagerImpl();
    private final PageDefineDao definitions = Mockito.mock(PageDefineDao.class);

    @BeforeEach
    void prepare() {
        draft.setApplicationId("app");
        draft.setTopUnit("tenant");
        draft.setPageId("page");
        draft.setPageDefinition(JSONObject.parseObject("""
            {
              "paramsSchema":{"filter":{"kind":"string"}},
              "body":{"component":"Container","children":[{"id":"form-1","component":"Form"}]},
              "assistantActions":{"lookup":{"effect":"query","label":"Lookup","method":"applyFilters","formRef":"form-1","inputs":["filter"]}}
            }"""));
        draft.setDataStructure(JSONObject.parseObject("""
            {"state":{"view":{"type":"array","default":[]}},"methods":{"applyFilters":{"params":["filter"],"body":[
              {"type":"callGateway","method":"GET","gatewayFileId":"source",
               "params":{"q":"{{ params.filter }}"},"onSuccess":[{"type":"setState","key":"view","value":"{{ response.rows }}"}]}
            ]}}}"""));
        app.setApplicationId("app");
        app.setTopUnit("tenant");
        api.setOptApiId("source");
        api.setPublishTime(new java.util.Date());
        api.setTaskType("G");
        api.setTopUnit("tenant");
        api.setApplicationId("app");
        api.setExtProps(JSONObject.parseObject("{\"x-agent\":{\"execution\":{\"effect\":\"read\"}}}"));
        api.getExtProps().put("params", JSONArray.of(JSONObject.of("paramName", "q", "paramIn", "query", "type", "string")));
        OptApiInfoDao apiDao = Mockito.mock(OptApiInfoDao.class);
        Mockito.when(apiDao.getObjectById("source")).thenReturn(api);
        ApplicationInfoDao apps = Mockito.mock(ApplicationInfoDao.class);
        Mockito.when(apps.getObjectExcludeLazyById("app")).thenReturn(app);
        PageDraftDao drafts = Mockito.mock(PageDraftDao.class);
        Mockito.when(drafts.getObjectById("page")).thenReturn(draft);
        ReflectionTestUtils.setField(manager, "pageDefineDao", definitions);
        ReflectionTestUtils.setField(manager, "pageDraftDao", drafts);
        ReflectionTestUtils.setField(manager, "applicationDocumentManager", Mockito.mock(ApplicationDocumentManager.class));
        ReflectionTestUtils.setField(manager, "applicationInfoDao", apps);
        ReflectionTestUtils.setField(manager, "optApiInfoDao", apiDao);
    }

    @Test
    void publishesSplitFieldsAndProjectsBindingsAndIdenticalMountDigest() {
        PageDefine page = manager.publishPageDraft("page", "developer");
        JSONObject row = JSONObject.from(page);
        Mockito.when(definitions.getRuntimeEntry("app", "page")).thenReturn(row);
        Mockito.when(definitions.getObjectById("page")).thenReturn(page);
        ApplicationManager applications = Mockito.mock(ApplicationManager.class);
        Mockito.when(applications.getApplicationInfoById("app")).thenReturn(app);
        PageMetaManagerImpl meta = new PageMetaManagerImpl();
        ReflectionTestUtils.setField(meta, "pageDefineDao", definitions);
        ReflectionTestUtils.setField(meta, "applicationManager", applications);
        JSONObject details = meta.getEntry("app", "page");
        JSONObject expected = JSONObject.parseObject("""
            {"lookup":{"effect":"query","label":"Lookup","inputs":["filter"],
                       "gateways":[{"gatewayFileId":"source","bindings":{"q":"filter"}}]}}""");
        Assertions.assertEquals(expected, details.getJSONObject("assistantActions"));

        PageController controller = new PageController();
        ReflectionTestUtils.setField(controller, "pageDefineManager", manager);
        JSONObject loaded = controller.getPageDefinition("page", new MockHttpServletRequest());
        Assertions.assertEquals(details.getString("definitionDigest"), loaded.getString("definitionDigest"));
        Assertions.assertEquals(PagePublicationDigest.digest(page), loaded.getString("definitionDigest"));
        Assertions.assertEquals(page.getDataStructure(), loaded.getJSONObject("structure"));
        Mockito.verify(definitions, Mockito.never()).getPcPageDefJson("page");
    }

    @ParameterizedTest
    @ValueSource(strings = {"foreignApp", "foreignTenant", "write", "noEffect", "disabled", "unknownStatus", "unpublished", "async", "post", "deleted",
        "differentQuery", "header", "requiredMissing"})
    void rejectsUnavailableOrIndirectGateway(String problem) {
        switch (problem) {
            case "foreignApp" -> api.setApplicationId("other");
            case "foreignTenant" -> api.setTopUnit("other");
            case "write" -> api.getExtProps().getJSONObject("x-agent").getJSONObject("execution").put("effect", "write");
            case "noEffect" -> api.setExtProps(null);
            case "disabled" -> api.setOptStatus("F");
            case "unknownStatus" -> api.setOptStatus("T");
            case "unpublished" -> api.setPublishTime(null);
            case "async" -> api.setAsyncRun(true);
            case "post" -> api.setTaskType("P");
            case "deleted" -> api.setDeleted(true);
            case "differentQuery" -> api.getExtProps().getJSONArray("params").getJSONObject(0).put("paramName", "another");
            case "header" -> api.getExtProps().getJSONArray("params").getJSONObject(0).put("paramIn", "header");
            case "requiredMissing" -> api.getExtProps().getJSONArray("params")
                .add(JSONObject.of("paramName", "other", "paramIn", "query", "required", true, "type", "string"));
        }
        Assertions.assertThrows(ObjectException.class, () -> manager.publishPageDraft("page", "developer"));
        Mockito.verifyNoInteractions(definitions);
    }

    @Test
    void resultMustReferenceAnExactPublishedScalarInTheUnwrappedQueryResponse() {
        JSONObject action = draft.getPageDefinition().getJSONObject("assistantActions").getJSONObject("lookup");
        JSONObject result = JSONObject.of("apiId", "source", "path", JSONArray.of("metric"), "label", "Result", "unit", "items");
        action.put("result", result);
        Assertions.assertThrows(ObjectException.class, () -> manager.publishPageDraft("page", "developer"));
        JSONObject schema = JSONObject.parseObject("""
            {"type":"object","properties":{"code":{"type":"integer"},"data":{"type":"object","properties":{
              "metric":{"type":"number"},"groups":{"type":"array","items":{"type":"number"}}
            }}}}""");
        api.getExtProps().put("responses", JSONArray.of(JSONObject.of("statusCode", "200", "schema", schema)));
        PageDefine page = manager.publishPageDraft("page", "developer");
        Assertions.assertEquals(result, PageAssistantActions.project(page.getPageDefinition(), page.getDataStructure())
            .getJSONObject("lookup").getJSONObject("result"));
        rejectChanges(result, r -> r.put("path", JSONArray.of("groups")));
        rejectChanges(result, r -> r.put("path", JSONArray.of("data", "metric")));
        rejectChanges(result, r -> r.put("path", JSONArray.of("other")));
        rejectChanges(result, r -> r.put("apiId", "unknown"));
        rejectChanges(result, r -> r.put("path", JSONArray.of("__proto__")));
        rejectChanges(result, r -> r.put("sum", true));
    }

    @Test
    void rejectsEffectsOutsideTheDeclaredQueryAndInvalidReferences() {
        JSONObject method = draft.getDataStructure().getJSONObject("methods").getJSONObject("applyFilters");
        JSONObject call = method.getJSONArray("body").getJSONObject(0);
        rejectChanges(call, c -> c.put("gatewayFileId", "{{ params.filter }}"));
        rejectChanges(call, c -> c.put("params", JSONObject.of("q", "{{ state.other }}")));
        rejectChanges(call, c -> c.put("params", JSONObject.of("__proto__", "{{ params.filter }}")));
        rejectChanges(call, c -> c.put("type", "script"));
        rejectChanges(call, c -> c.put("onError", JSONArray.of(JSONObject.of("type", "emit"))));
        rejectChanges(call, c -> c.put("onSuccess", JSONArray.of(JSONObject.of("type", "setState",
            "key", "view", "value", "{{ response.constructor }}"))));
        draft.getDataStructure().getJSONObject("state").put("__private", new JSONObject());
        rejectChanges(call, c -> c.put("onSuccess", JSONArray.of(JSONObject.of("type", "setState",
            "key", "__private", "value", "{{ response }}"))));
        rejectChanges(call, c -> c.put("onSuccess", JSONArray.of(JSONObject.of("type", "setState",
            "key", "view", "value", "{{ response.a.b.c.d.e.f.g }}"))));
        rejectChanges(method, m -> m.put("body", JSONArray.of(call, call)));
        rejectChanges(method, m -> m.put("params", JSONArray.of("different")));
        JSONObject page = draft.getPageDefinition();
        rejectChanges(page, p -> p.put("watchers", JSONArray.of(JSONObject.of("sourcePath", "view"))));
        rejectChanges(page, p -> p.put("dataSources", JSONObject.of("trigger", JSONObject.of("auto", true))));
        rejectChanges(page, p -> p.put("body", JSONArray.of(p.get("body"), p.get("body"))));
        rejectChanges(page, p -> p.put("paramsSchema", new JSONObject()));
        rejectChanges(page.getJSONObject("paramsSchema").getJSONObject("filter"), p -> p.put("typeRef", "other"));
        rejectChanges(page.getJSONObject("paramsSchema").getJSONObject("filter"), p -> p.put("enumFromState", "view"));
        rejectChanges(draft.getDataStructure(), s -> s.put("watchers", JSONArray.of(JSONObject.of("enabled", true))));
        rejectChanges(draft.getDataStructure(), s -> s.put("assistantActions", new JSONObject()));
        rejectChanges(page, p -> p.put("config", JSONObject.of("type", "react-page", "source", "export default {}")));
        rejectChanges(page, p -> p.put("surface", "mobile"));
        Assertions.assertNotNull(manager.publishPageDraft("page", "developer"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"body", "dialogs", "templates"})
    void nestedPageLifecyclesAreOnlyAllowedOnOrdinaryPages(String root) {
        JSONObject page = draft.getPageDefinition();
        JSONObject model = JSONObject.of("component", "Model", "if", "{{ state.show }}");
        switch (root) {
            case "body" -> page.getJSONObject("body").put("slots", JSONObject.of("extra", JSONArray.of(model)));
            case "dialogs" -> page.put("dialogs", JSONArray.of(JSONObject.of("component", "Modal",
                "props", JSONObject.of("title", model))));
            case "templates" -> page.put("templates", JSONObject.of("cell", model));
        }
        Assertions.assertThrows(ObjectException.class, () -> manager.publishPageDraft("page", "developer"));
        Mockito.verifyNoInteractions(definitions);
        page.remove("assistantActions");
        Assertions.assertNotNull(manager.publishPageDraft("page", "developer"));
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "{'component':'Input','events':{'onFocus':[]}}",
        "{'component':'Button','props':{'menu':{'onClick':[]}}}",
        "{'component':'Modal','props':{'afterOpenChange':[]}}",
        "{'component':'List','props':{'loadMore':'{{ state.handler }}'}}",
        "{'component':'Input','props':{'ref':'{{ state.handler }}'}}",
        "{'component':'Button','events':{'menu.onClick':[]}}",
        "{'component':'Button','props':{'onClick':'{{ state.handler }}'}}",
        "{'component':'Button','props':{'__type':'JSExpression','value':'state.props'}}",
        "{'component':'Table','props':{'columns':[{'render':{'type':'JSFunction','body':'return 1'}}]}}",
        "{'component':'Form','events':'{{ state.events }}'}"
    })
    void automaticOrDynamicCallbacksAreOnlyAllowedOnOrdinaryPages(String json) {
        JSONObject page = draft.getPageDefinition();
        page.put("dialogs", JSONArray.of(JSONObject.of("component", "Modal",
            "props", JSONObject.of("title", JSONObject.parseObject(json)))));
        Assertions.assertThrows(ObjectException.class, () -> manager.publishPageDraft("page", "developer"));
        Mockito.verifyNoInteractions(definitions);
        page.remove("assistantActions");
        Assertions.assertNotNull(manager.publishPageDraft("page", "developer"));
    }

    @Test
    void manualButtonAndFormHandlersRemainAvailable() {
        JSONObject page = draft.getPageDefinition();
        JSONArray chain = JSONArray.of(JSONObject.of("type", "callMethod", "name", "applyFilters"));
        JSONObject button = JSONObject.of("component", "Button", "props", JSONObject.of("onClick", chain));
        page.put("body", JSONObject.of("component", "Form", "id", "form-1", "events", JSONObject.of("onFinish", chain),
            "eventMeta", JSONObject.of("onFinish", JSONObject.of("enabled", true)),
            "props", JSONObject.of("extra", button), "slots", JSONObject.of("footer",
            JSONObject.of("component", "Button", "events", JSONObject.of("onClick", chain)))));
        page.put("templates", JSONObject.of("form", JSONObject.of("component", "Form", "props", JSONObject.of("onFinish", chain))));
        Assertions.assertNotNull(manager.publishPageDraft("page", "developer"));
    }

    private void rejectChanges(JSONObject field, Consumer<JSONObject> change) {
        JSONObject original = new JSONObject(field);
        change.accept(field);
        Assertions.assertThrows(ObjectException.class, () -> manager.publishPageDraft("page", "developer"));
        field.clear();
        field.putAll(original);
    }
}
