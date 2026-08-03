package net.locode.platform.framework.filter;

import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Set;

class M2mSecurityFilterTest {

    @Test
    void csrfAllowsServerRequestWithoutBrowserOrigin() throws Exception {
        CsrfFilter filter = new CsrfFilter(Set.of(), Set.of());
        MockHttpServletRequest request = new MockHttpServletRequest(
                "POST", "/sys/auth/oauth/token");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        Assertions.assertEquals(200, response.getStatus());
    }

    @Test
    void tokenEndpointUsesLoginRateLimit() {
        RateLimitFilter filter = new RateLimitFilter(100, 10, 5, null);

        Integer limit = ReflectionTestUtils.invokeMethod(
                filter, "resolveLimit", "/sys/auth/oauth/token");

        Assertions.assertEquals(10, limit);
    }
}
