package net.locode.platform.file.controller;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.bind.annotation.RequestMapping;

import java.lang.reflect.Method;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

class FileLibraryControllerTest {
    private final FileLibraryManager manager = Mockito.mock(FileLibraryManager.class);
    private final FileLibraryController controller = new FileLibraryController();
    private final HttpServletRequest request = Mockito.mock(HttpServletRequest.class);
    private final UserInfo actor = new UserInfo();

    @BeforeEach
    void setup() {
        actor.setUserCode("fixture-session-user");
        actor.setUserStatus("T");
        ReflectionTestUtils.setField(controller, "fileLibraryManager", manager);
    }

    @Test
    void lifecycleAndQueriesPassOnlyTheApplicationContextAndRealSessionUser() {
        JSONObject result = JSONObject.of("libraryInfo", new FileLibraryInfo());
        Mockito.when(manager.createLibrary("app-a", "A group library", actor)).thenReturn(result);
        Mockito.when(manager.renameLibrary("app-a", "group-a", "Renamed", actor)).thenReturn(result);
        Mockito.when(manager.getLibrary("app-a", "group-a", actor)).thenReturn(result);
        Mockito.when(manager.listAccessibleLibraries("app-a", actor, "G")).thenReturn(List.of());
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(actor);
            Assertions.assertSame(result, controller.createLibrary("app-a", JSONObject.of("libraryName", "A group library"), request));
            Assertions.assertSame(result, controller.renameLibrary("app-a", "group-a", JSONObject.of("libraryName", "Renamed"), request));
            Assertions.assertSame(result, controller.getLibrary("app-a", "group-a", request));
            Assertions.assertEquals(List.of(), controller.listAccessibleLibraries("app-a", "G", request));
            controller.deleteLibrary("app-a", "group-a", request);
            Mockito.verify(manager).createLibrary("app-a", "A group library", actor);
            Mockito.verify(manager).renameLibrary("app-a", "group-a", "Renamed", actor);
            Mockito.verify(manager).getLibrary("app-a", "group-a", actor);
            Mockito.verify(manager).listAccessibleLibraries("app-a", actor, "G");
            Mockito.verify(manager).deleteLibrary("app-a", "group-a", actor);
            Mockito.verifyNoInteractions(request);
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"libraryType", "libraryId", "ownUser", "ownUnit", "topUnit", "roleCode", "isDeleted"})
    void createAndRenameRejectClientIdentityAndTypeFields(String field) {
        JSONObject command = JSONObject.of("libraryName", "A library", field, "forged");
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(actor);
            Assertions.assertThrows(ObjectException.class, () -> controller.createLibrary("app-a", command, request));
            Assertions.assertThrows(ObjectException.class, () -> controller.renameLibrary("app-a", "group-a", command, request));
            Mockito.verifyNoInteractions(manager);
        }
    }

    @Test
    void nullCommandsCannotCreateOrRenameStorage() {
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(actor);
            Assertions.assertThrows(ObjectException.class, () -> controller.createLibrary("app-a", null, request));
            Assertions.assertThrows(ObjectException.class, () -> controller.renameLibrary("app-a", "group-a", null, request));
            Mockito.verifyNoInteractions(manager);
        }
    }

    @Test
    void onlyTheUnifiedLibraryRoutesAreRegisteredAndFileFolderRoutesStaySeparate() {
        Assertions.assertEquals(Set.of(
                "GET /file/library", "POST /file/library", "GET /file/library/{libraryId}",
                "PUT /file/library/{libraryId}", "DELETE /file/library/{libraryId}",
                "POST /file/library/personal/ensure", "POST /file/library/organization/{unitCode}/ensure",
                "GET /file/library/{libraryId}/stat", "GET /file/library/application/{applicationId}/stat"),
                routes(FileLibraryController.class));
        Set<String> fileRoutes = routes(FileController.class);
        Assertions.assertTrue(fileRoutes.containsAll(Set.of(
                "POST /file/info/folder", "PUT /file/info/folder", "DELETE /file/info/folder/{folderId}",
                "GET /file/info/folder/{folderId}/sub", "GET /file/info/folder/{folderId}/files",
                "PUT /file/info/file", "DELETE /file/info/file/{fileId}")));
        Assertions.assertTrue(fileRoutes.stream().noneMatch(route -> route.contains("library") || route.contains("stat/application")));
        for (String name : List.of(
                "net.locode.platform.file.controller.WorkgroupFileLibraryController",
                "net.locode.platform.file.service.WorkgroupFileLibraryManager",
                "net.locode.platform.file.service.impl.WorkgroupFileLibraryManagerImpl")) {
            Assertions.assertThrows(ClassNotFoundException.class, () -> Class.forName(name), name);
        }
    }

    private Set<String> routes(Class<?> controllerType) {
        RequestMapping base = AnnotatedElementUtils.findMergedAnnotation(controllerType, RequestMapping.class);
        Assertions.assertNotNull(base);
        String prefix = base.value()[0];
        Set<String> routes = new LinkedHashSet<>();
        for (Method method : controllerType.getDeclaredMethods()) {
            RequestMapping mapping = AnnotatedElementUtils.findMergedAnnotation(method, RequestMapping.class);
            if (mapping == null) continue;
            List<String> paths = mapping.value().length == 0 ? List.of("") : Arrays.asList(mapping.value());
            for (String path : paths) for (var httpMethod : mapping.method()) routes.add(httpMethod + " " + prefix + path);
        }
        return routes;
    }
}
