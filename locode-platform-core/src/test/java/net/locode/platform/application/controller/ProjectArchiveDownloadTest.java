package net.locode.platform.application.controller;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.service.ProjectGitManager;
import net.locode.platform.application.service.ProjectReleaseManager;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.nio.file.Path;

class ProjectArchiveDownloadTest {
    @Test
    void releaseDownloadUsesVersionLabelAsASingleFilenameAndVerifiesContent() throws Exception {
        ProjectReleaseManager releases = Mockito.mock(ProjectReleaseManager.class);
        ApplicationVersionController controller = new ApplicationVersionController();
        ReflectionTestUtils.setField(controller, "releaseManager", releases);
        UserInfo user = new UserInfo();
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.getSession().setAttribute("userInfo", user);
        ProjectArchivePackage archive = ProjectArchiveIO.readDirectory(Path.of(
                getClass().getClassLoader().getResource("project-version-v2/release-package").toURI()));
        Mockito.when(releases.get("SourceA", "version-id", user)).thenReturn(JSONObject.of("versionLabel", "测试/0.0.1"));
        Mockito.when(releases.getReleasedArchive("SourceA", "version-id", user)).thenReturn(archive);

        MockHttpServletResponse response = new MockHttpServletResponse();
        controller.releaseArchive("SourceA", "version-id", request, response);

        String disposition = response.getHeader(HttpHeaders.CONTENT_DISPOSITION);
        Assertions.assertTrue(disposition.contains("filename*=UTF-8''SourceA-%E6%B5%8B%E8%AF%95_0.0.1.zip"));
        Assertions.assertEquals("SourceA-测试_0.0.1.zip", ContentDisposition.parse(disposition).getFilename());
        byte[] body = response.getContentAsByteArray();
        Assertions.assertEquals("application/zip", response.getContentType());
        Assertions.assertEquals(body.length, response.getContentLengthLong());
        Assertions.assertEquals(ProjectArchiveSupport.sha256(body), response.getHeader("X-Archive-SHA256"));
        Assertions.assertEquals("no-store", response.getHeader(HttpHeaders.CACHE_CONTROL));
        Assertions.assertEquals("Content-Disposition, X-Archive-SHA256",
                response.getHeader(HttpHeaders.ACCESS_CONTROL_EXPOSE_HEADERS));
        Assertions.assertEquals(archive.manifest(), ProjectArchiveIO.readZip(body).manifest());
    }

    @Test
    void commitDownloadReadsTheFullShaAndNamesTheZipWithTheDisplayedSha() throws Exception {
        ProjectGitManager git = Mockito.mock(ProjectGitManager.class);
        GitVersionController controller = new GitVersionController();
        ReflectionTestUtils.setField(controller, "projectGitManager", git);
        UserInfo user = new UserInfo();
        String commit = "902ca1e3bf" + "0".repeat(30);
        byte[] archive = {1, 2, 3};
        Mockito.when(git.commitArchive("Pnfcj5us", commit, user)).thenReturn(archive);

        MockHttpServletResponse response = MockMvcBuilders.standaloneSetup(controller).build()
                .perform(MockMvcRequestBuilders.get("/app/git/Pnfcj5us/commits/{commitId}/archive", commit)
                        .sessionAttr("userInfo", user).header(HttpHeaders.RANGE, "bytes=0-0"))
                .andReturn().getResponse();

        Assertions.assertEquals(200, response.getStatus());
        Assertions.assertEquals("none", response.getHeader(HttpHeaders.ACCEPT_RANGES));
        Assertions.assertEquals("Pnfcj5us-902ca1e3bf.zip",
                ContentDisposition.parse(response.getHeader(HttpHeaders.CONTENT_DISPOSITION)).getFilename());
        Assertions.assertArrayEquals(archive, response.getContentAsByteArray());
    }
}
