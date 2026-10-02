package net.locode.platform.framework.filter;

import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.util.List;
import java.util.Map;
import java.util.Set;

class ProjectGenerationHeaderFilterTest {

    @Test
    void originalSharedGenerationProofSurvivesTheRealFilter() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/res/table");
        String original = "{\"TestDB\":\"0\",\"B\":\"9007199254740993\"}";
        request.addHeader("x-project-generations", original);
        new XssFilter(Set.of()).doFilter(request, new MockHttpServletResponse(), (filtered, response) -> {
            HttpServletRequest actual = (HttpServletRequest) filtered;
            Assertions.assertEquals(original, actual.getHeader(ProjectWriteTargetResolver.GENERATIONS_HEADER));
            Assertions.assertEquals(Map.of("TestDB", "0", "B", "9007199254740993"),
                    ProjectWriteTargetResolver.expectedGenerations(actual));
        });
    }

    @Test
    void invalidProofsRemainRejectedAfterTheFilter() throws Exception {
        for (String invalid : List.of("[]", "null", "{\"TestDB\":0}", "{\"TestDB\":false}",
                "{\"TestDB\":\"-1\"}", "{\"TestDB\":\"00\"}", "{\"TestDB\":\" 0\"}",
                "{\"TestDB\":\"9223372036854775808\"}", "{\"\":\"0\"}", "{broken}")) {
            MockHttpServletRequest request = new MockHttpServletRequest("POST", "/res/table");
            request.addHeader(ProjectWriteTargetResolver.GENERATIONS_HEADER, invalid);
            new XssFilter(Set.of()).doFilter(request, new MockHttpServletResponse(), (filtered, response) ->
                    Assertions.assertThrows(ObjectException.class, () ->
                            ProjectWriteTargetResolver.expectedGenerations((HttpServletRequest) filtered), invalid));
        }
    }

    @Test
    void missingProofIsStillRequired() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/res/table");
        new XssFilter(Set.of()).doFilter(request, new MockHttpServletResponse(), (filtered, response) ->
                Assertions.assertThrows(ObjectException.class, () ->
                        ProjectWriteTargetResolver.expectedGenerations((HttpServletRequest) filtered)));
    }

    @Test
    void ordinaryHeadersAndParametersKeepHtmlEncoding() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/res/table");
        request.addHeader("X-Display-Name", "<script>\"test\"</script>");
        request.addParameter("name", "<b>test</b>");
        request.addHeader(ProjectWriteTargetResolver.GENERATION_HEADER, "0");
        new XssFilter(Set.of()).doFilter(request, new MockHttpServletResponse(), (filtered, response) -> {
            HttpServletRequest actual = (HttpServletRequest) filtered;
            Assertions.assertEquals("&lt;script&gt;&quot;test&quot;&lt;/script&gt;", actual.getHeader("X-Display-Name"));
            Assertions.assertEquals("&lt;b&gt;test&lt;/b&gt;", actual.getParameter("name"));
            Assertions.assertEquals("0", ProjectWriteTargetResolver.expectedGeneration(actual));
        });
    }
}
