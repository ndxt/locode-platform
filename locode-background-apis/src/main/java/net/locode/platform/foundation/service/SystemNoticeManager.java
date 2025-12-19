package net.locode.platform.foundation.service;

import net.locode.platform.foundation.po.SystemNotice;

public interface SystemNoticeManager {

    void saveSystemNotice(SystemNotice notice);

    void updateNoticeStatus(String noticeId, String userCode, String noticeStatus);

    void deleteSystemNotice(String noticeId, String userCode);

}
