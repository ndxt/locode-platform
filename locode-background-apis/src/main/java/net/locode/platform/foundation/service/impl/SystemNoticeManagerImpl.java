package net.locode.platform.foundation.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import net.locode.platform.foundation.dao.SystemNoticeDao;
import net.locode.platform.foundation.po.SystemNotice;
import net.locode.platform.foundation.service.SystemNoticeManager;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Map;

/**
 * 系统通知管理服务实现
 * 实现MessageSender接口，将消息保存到数据库
 * @author codefan@sina.com
 */
@Service("systemNotifyManager")
@Transactional
public class SystemNoticeManagerImpl implements SystemNoticeManager {

    private static final Logger logger = LoggerFactory.getLogger(SystemNoticeManagerImpl.class);

    @Autowired
    private SystemNoticeDao systemNoticeDao;

    @Override
    public void saveSystemNotice(SystemNotice notice) {
        if(notice == null) {
            return;
        }
        if(StringUtils.isBlank(notice.getNoticeId())) {
            notice.setNoticeId(UuidOpt.getUuidAsString22());
        }
        if(notice.getCreateTime() == null) {
            notice.setCreateTime(DatetimeOpt.currentUtilDate());
        }
        if(StringUtils.isBlank(notice.getNoticeStatus())) {
            notice.setNoticeStatus(SystemNotice.NOTICE_STATUS_UNSENT);
        }
        systemNoticeDao.saveNewObject(notice);
    }

    @Override
    public void updateNoticeStatus(String noticeId, String userCode, String noticeStatus) {
        if(StringUtils.isBlank(noticeId) || StringUtils.isBlank(userCode)) {
            logger.warn("更新通知状态失败: noticeId或userCode为空");
            return;
        }
        SystemNotice notice = systemNoticeDao.getObjectById(Map.of(
                "noticeId", noticeId,"userCode", userCode));
        if(notice != null) {
            notice.setNoticeStatus(noticeStatus);
            if(SystemNotice.NOTICE_STATUS_SEND_SUCCEED.equals(noticeStatus)) {
                notice.setNoticeTime(DatetimeOpt.currentUtilDate());
            }
            systemNoticeDao.updateObject(notice);
        } else {
            logger.warn("未找到通知记录: noticeId={}, userCode={}", noticeId, userCode);
        }
    }

    @Override
    public void deleteSystemNotice(String noticeId, String userCode) {
        if(StringUtils.isBlank(noticeId) || StringUtils.isBlank(userCode)) {
            logger.warn("删除通知失败: noticeId或userCode为空");
            return;
        }
        systemNoticeDao.deleteObjectById(Map.of(
                "noticeId", noticeId,"userCode", userCode));
    }

}
