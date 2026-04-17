package net.locode.platform.framework.session;

import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import org.springframework.session.Session;

import java.util.Map;

/**
 * Session 数据管理接口
 * 统一处理 session 写入和并发登录检查
 */
public interface SessionDataManager {

    /**
     * 删除指定的 session
     * @param sessionId sessionId
     */
    void deleteSession(String sessionId);

    /**
     * 删除用户的所有 session，除了指定的 session
     * @param userCode 用户代码
     * @param exceptSessionId 需要保留的 sessionId
     */
    void kickOtherSessionByName(String userCode, String exceptSessionId);

    /**
     * 根据 sessionId 获取 session
     * @param sessionId sessionId
     * @return  session内容
     */
    Session getSessionById(String sessionId);

    /**
     * 设置登录 session 数据，同时执行并发登录检查
     * 替代原来的：
     *   SessionDataUtils.setSessionUser(request, userInfo)
     *   SessionDataUtils.setSessionLoginInfo(request, loginInfo)
     * @param request HTTP 请求
     * @param userInfo 用户信息
     * @param loginInfo 登录信息
     */
    void setSessionData(HttpServletRequest request, UserInfo userInfo, LoginInfo loginInfo);
}
