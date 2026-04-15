package net.locode.platform.framework.session;

public interface CentitSessionRepo {
    void kickSessionByName(String userCode, String exceptSessionId);
}
