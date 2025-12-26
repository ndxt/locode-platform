package net.locode.platform.foundation.service;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.foundation.po.SystemNotice;

import java.util.List;

public interface SystemNoticeManager {

    void saveSystemNotice(SystemNotice notice);

    void updateNoticeStatus(String noticeId, String userCode, String noticeStatus);

    void deleteSystemNotice(String noticeId, String userCode);

    SystemNotice getSystemNoticeById(String noticeId, String userCode);
    /**
     * 统计用户未读消息数
     * @param topUnit 不能为空
     * @param application 可以为空
     * @param userCode 不能为空
     */
    int countUserUnreadNotice(String topUnit, String application, String userCode);

    /**
     * 列出用户消息
     * @param topUnit 不能为空
     * @param application 可以为空
     * @param userCode 不能为空
     * @param noticeStatus 不能为空，默认值U 未读，可以是 S 和 A  ，A表示所有的状态 all
     * @param pageDesc 分页设置
     */
    List<SystemNotice> listUserNotice(String topUnit, String application, String userCode, String noticeStatus, PageDesc pageDesc);

    /**
     * 列出应用消息, 供管理员使用，用于查询某个应用下发送失败的消息
     * @param topUnit 不能为空
     * @param applicationId 不能为空
     * @param sendType 不能为空
     * @param noticeStatus 不能为空，默认值U 未读，可以是 S 和 A  ，A表示所有的状态 all
     * @param pageDesc 分页设置
     */
    List<SystemNotice> listApplicationNotice(String topUnit, String applicationId, String sendType, String noticeStatus, PageDesc pageDesc);
}
