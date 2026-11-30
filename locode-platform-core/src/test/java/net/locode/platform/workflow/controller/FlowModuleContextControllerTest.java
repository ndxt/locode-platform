package net.locode.platform.workflow.controller;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ModuleManager;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.framework.certification.McpAccessTokenAuthenticationContext;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.dto.McpAccessTokenPrincipal;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.service.FlowModuleContextManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.function.Supplier;

class FlowModuleContextControllerTest {
    private FlowModuleController controller;
    private FlowModuleContextManager context;
    private ModuleManager modules;
    private ApplicationManager applications;
    private ProjectWriteGateManager gate;
    private ProjectWriteTargetResolver resolver;
    private final MockHttpServletRequest request = new MockHttpServletRequest();
    private final ModuleInfo module = new ModuleInfo();

    @BeforeEach
    void setup() {
        controller = new FlowModuleController();
        context = Mockito.mock(FlowModuleContextManager.class);
        modules = Mockito.mock(ModuleManager.class);
        applications = Mockito.mock(ApplicationManager.class);
        gate = Mockito.mock(ProjectWriteGateManager.class);
        resolver = Mockito.mock(ProjectWriteTargetResolver.class);
        ReflectionTestUtils.setField(controller, "flowModuleContextManager", context);
        ReflectionTestUtils.setField(controller, "moduleManager", modules);
        ReflectionTestUtils.setField(controller, "applicationManager", applications);
        ReflectionTestUtils.setField(controller, "projectWriteGateManager", gate);
        ReflectionTestUtils.setField(controller, "projectWriteTargetResolver", resolver);
        module.setModuleId("module"); module.setApplicationId("app");
        request.addHeader("X-Project-Generation", "7");
    }

    @Test
    void previewDoesNotEnterWriteGateAndConfirmedNativeWriteUsesCallerGeneration() {
        UserInfo user = new UserInfo(); user.setUserCode("developer");
        try (var auth = Mockito.mockStatic(FlowOptAuthUtil.class); var sessions = Mockito.mockStatic(SessionDataUtils.class)) {
            auth.when(() -> FlowOptAuthUtil.assertModule(modules, applications, "module", request, true)).thenReturn(module);
            sessions.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            JSONObject input = JSONObject.of("confirmWrite", false);
            controller.updateModuleContext("module", "app", input, request);
            Mockito.verifyNoInteractions(gate);
            Mockito.when(gate.execute(Mockito.eq("app"), Mockito.eq("7"), Mockito.eq(user),
                Mockito.eq(ProjectWriteGateManager.WriteMode.CONTENT), Mockito.any())).thenAnswer(call -> ((Supplier<?>) call.getArgument(4)).get());
            input.put("confirmWrite", true);
            controller.updateModuleContext("module", "app", input, request);
            Mockito.verify(gate).execute(Mockito.eq("app"), Mockito.eq("7"), Mockito.eq(user),
                Mockito.eq(ProjectWriteGateManager.WriteMode.CONTENT), Mockito.any());
            Mockito.verify(context, Mockito.times(2)).updateModuleContext("module", input, "developer");
        }
    }

    @Test
    void fixedCatalogWriteKeepsNativeResourceConfigurationPermissionAndRefusedGateCannotMutate() {
        UserInfo user = new UserInfo(); user.setUserCode("developer");
        try (var auth = Mockito.mockStatic(FlowOptAuthUtil.class); var sessions = Mockito.mockStatic(SessionDataUtils.class)) {
            auth.when(() -> FlowOptAuthUtil.assertModule(modules, applications, "module", request, true)).thenReturn(module);
            sessions.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            Mockito.when(gate.executeResourceConfiguration(Mockito.eq("app"), Mockito.eq("7"), Mockito.eq(user), Mockito.any()))
                .thenThrow(new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "refused"));
            Assertions.assertThrows(ObjectException.class, () -> controller.updateOrganizationDictionary(
                "module", "app", JSONObject.of("confirmWrite", true), request));
            Mockito.verifyNoInteractions(context);
        }
    }

    @Test
    void tenantResourceAdminCanPreviewAndWriteFixedCatalogWithoutProjectDeveloperPermission() {
        UserInfo user = new UserInfo(); user.setUserCode("resource-admin");
        ApplicationInfo application = new ApplicationInfo(); application.setApplicationId("app"); application.setTopUnit("tenant");
        try (var auth = Mockito.mockStatic(FlowOptAuthUtil.class); var sessions = Mockito.mockStatic(SessionDataUtils.class);
             var security = Mockito.mockStatic(SecurityMetadata.class)) {
            auth.when(() -> FlowOptAuthUtil.assertModule(modules, applications, "module", request, false)).thenReturn(module);
            auth.when(() -> FlowOptAuthUtil.assertModule(modules, applications, "module", request, true))
                .thenThrow(new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "developer required"));
            auth.when(() -> FlowOptAuthUtil.assertApplication(applications, "app", request, false)).thenReturn(application);
            sessions.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            Mockito.when(gate.executeResourceConfiguration(Mockito.eq("app"), Mockito.eq("7"), Mockito.eq(user), Mockito.any()))
                .thenAnswer(call -> ((Supplier<?>) call.getArgument(3)).get());
            JSONObject input = JSONObject.of("confirmWrite", false);
            controller.updateOrganizationDictionary("module", "app", input, request);
            input.put("confirmWrite", true);
            controller.updateOrganizationDictionary("module", "app", input, request);
            Mockito.verify(context, Mockito.times(2)).updateOrganizationDictionary("module", input);
            auth.verify(() -> FlowOptAuthUtil.assertModule(modules, applications, "module", request, true), Mockito.never());
            security.verify(() -> SecurityMetadata.assertResourceAdmin("tenant", "resource-admin"), Mockito.times(2));
            Assertions.assertThrows(ObjectException.class, () -> controller.updateModuleContext("module", "app", JSONObject.of("confirmWrite", false), request));
        }
    }

    @Test
    void patOutsideTheModuleTenantCannotReadItsContext() {
        ApplicationInfo app = new ApplicationInfo();
        app.setApplicationId("app");
        app.setTopUnit("other-tenant");
        Mockito.when(modules.getModuleById("module")).thenReturn(module);
        Mockito.when(applications.getApplicationInfoById("app")).thenReturn(app);
        UserInfo user = new UserInfo();
        user.setUserCode("caller");
        McpAccessTokenPrincipal principal = new McpAccessTokenPrincipal();
        principal.setUserInfo(user);
        McpAccessTokenAuthenticationContext.setPrincipal(request, principal);

        try (var membership = Mockito.mockStatic(CodeRepositoryUtil.class)) {
            ObjectException denied = Assertions.assertThrows(ObjectException.class,
                () -> controller.readModuleContext("module", "app", request));
            Assertions.assertEquals(ResponseData.ERROR_FORBIDDEN, denied.getExceptionCode());
            membership.verify(() -> CodeRepositoryUtil.listUserUnits("other-tenant", "caller"));
            Mockito.verifyNoInteractions(context);
        }
    }

    @Test
    void readAndPreviewRejectForeignApplicationBeforeNativeContextAccess() {
        try (var auth = Mockito.mockStatic(FlowOptAuthUtil.class)) {
            auth.when(() -> FlowOptAuthUtil.assertModule(modules, applications, "module", request, false)).thenReturn(module);
            auth.when(() -> FlowOptAuthUtil.assertModule(modules, applications, "module", request, true)).thenReturn(module);
            Assertions.assertThrows(ObjectException.class, () -> controller.readModuleContext("module", "other", request));
            Assertions.assertThrows(ObjectException.class, () -> controller.readAssignmentContext("module", "other", null, null, null, request));
            Assertions.assertThrows(ObjectException.class, () -> controller.updateModuleContext("module", "other", JSONObject.of(), request));
            Assertions.assertThrows(ObjectException.class, () -> controller.updateOrganizationDictionary("module", "other", JSONObject.of(), request));
            Mockito.verifyNoInteractions(context, gate, resolver);
        }
    }
    @Test
    void paddedTargetsAreCanonicalBeforePermissionScopeAndGenerationChecks() {
        UserInfo user = new UserInfo(); user.setUserCode("developer");
        try (var auth = Mockito.mockStatic(FlowOptAuthUtil.class); var sessions = Mockito.mockStatic(SessionDataUtils.class)) {
            auth.when(() -> FlowOptAuthUtil.assertModule(modules, applications, "module", request, false)).thenReturn(module);
            auth.when(() -> FlowOptAuthUtil.assertModule(modules, applications, "module", request, true)).thenReturn(module);
            sessions.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            controller.readModuleContext(" module ", " app ", request);
            controller.readAssignmentContext(" module ", " app ", null, null, null, request);
            Mockito.when(gate.execute(Mockito.eq("app"), Mockito.eq("7"), Mockito.eq(user),
                Mockito.eq(ProjectWriteGateManager.WriteMode.CONTENT), Mockito.any()))
                .thenAnswer(call -> ((Supplier<?>) call.getArgument(4)).get());
            JSONObject input = JSONObject.of("confirmWrite", true);
            controller.updateModuleContext(" module ", " app ", input, request);
            Mockito.verify(context).readModuleContext("module");
            Mockito.verify(context).readAssignmentContext("module", null, null, null);
            Mockito.verify(context).updateModuleContext("module", input, "developer");
            Mockito.verify(resolver).assertResourceScope("app", "module", "module", request);
            Assertions.assertThrows(ObjectException.class,
                () -> controller.readModuleContext(" module ", " other ", request));
        }
    }

}
