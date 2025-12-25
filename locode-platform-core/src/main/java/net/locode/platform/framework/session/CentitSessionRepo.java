package net.locode.platform.framework.session;

public interface CentitSessionRepo {
    void kickSessionByName(String loginName, String exceptSessionId);
}
