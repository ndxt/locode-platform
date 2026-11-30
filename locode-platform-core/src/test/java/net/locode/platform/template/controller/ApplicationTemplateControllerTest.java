package net.locode.platform.template.controller;

import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.template.service.ApplicationTemplateManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.nio.charset.StandardCharsets;

class ApplicationTemplateControllerTest {
    private ApplicationTemplateManager templates;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        templates = Mockito.mock(ApplicationTemplateManager.class);
        ApplicationTemplateController controller = new ApplicationTemplateController();
        ReflectionTestUtils.setField(controller, "templates", templates);
        mvc = MockMvcBuilders.standaloneSetup(controller).build();
    }

    @Test
    void guestCanReadRootAndNestedMarkdown() throws Exception {
        byte[] readme = "# 模板".getBytes(StandardCharsets.UTF_8);
        Mockito.when(templates.readInfo("template-id", "readme.md", null)).thenReturn(readme);
        Mockito.when(templates.readInfo("template-id", "guide/setup.md", null)).thenReturn(readme);

        for (String path : new String[]{"/info", "/info/guide/setup.md"}) {
            MockHttpServletResponse response = mvc.perform(MockMvcRequestBuilders.get("/app/template/template-id" + path))
                    .andReturn().getResponse();
            Assertions.assertEquals(200, response.getStatus());
            Assertions.assertEquals("text/markdown;charset=UTF-8", response.getContentType());
            Assertions.assertEquals("no-store", response.getHeader(HttpHeaders.CACHE_CONTROL));
            Assertions.assertArrayEquals(readme, response.getContentAsByteArray());
        }
    }

    @Test
    void guestReceivesActiveDocumentsOnlyAsAttachments() throws Exception {
        Mockito.when(templates.readInfo("template-id", "assets/icon.svg", null))
                .thenReturn("<svg/>".getBytes(StandardCharsets.UTF_8));

        MockHttpServletResponse response = mvc.perform(MockMvcRequestBuilders.get("/app/template/template-id/info/assets/icon.svg"))
                .andReturn().getResponse();

        Assertions.assertEquals(200, response.getStatus());
        Assertions.assertEquals("application/octet-stream", response.getContentType());
        Assertions.assertEquals("nosniff", response.getHeader("X-Content-Type-Options"));
        ContentDisposition disposition = ContentDisposition.parse(response.getHeader(HttpHeaders.CONTENT_DISPOSITION));
        Assertions.assertTrue(disposition.isAttachment());
        Assertions.assertEquals("icon.svg", disposition.getFilename());
    }

    @Test
    void maintenanceDownloadUsesTheStandardZipResponse() throws Exception {
        UserInfo user = new UserInfo();
        byte[] zip = {1, 2, 3};
        Mockito.when(templates.download("template-id", user)).thenReturn(zip);

        MockHttpServletResponse response = mvc.perform(MockMvcRequestBuilders.get("/app/template/template-id/download")
                        .sessionAttr("userInfo", user))
                .andReturn().getResponse();

        Assertions.assertEquals(200, response.getStatus());
        Assertions.assertEquals("application/zip", response.getContentType());
        Assertions.assertEquals("template-template-id.zip", ContentDisposition.parse(
                response.getHeader(HttpHeaders.CONTENT_DISPOSITION)).getFilename());
        Assertions.assertEquals(ProjectArchiveSupport.sha256(zip), response.getHeader("X-Archive-SHA256"));
        Assertions.assertArrayEquals(zip, response.getContentAsByteArray());
    }
}
