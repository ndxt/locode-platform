package net.locode.platform.foundation.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.foundation.dao.SystemNoticeDao;
import net.locode.platform.foundation.po.SystemNotice;
import net.locode.platform.foundation.service.SystemNoticeManager;
import net.locode.platform.framework.notification.NotificationCenter;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.List;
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

    @Override
    public int countUserUnreadNotice(String topUnit, String application, String userCode) {
        if(StringUtils.isBlank(topUnit) || StringUtils.isBlank(userCode)) {
            logger.warn("统计未读消息失败: topUnit或userCode为空");
            return 0;
        }

        Map<String, Object> filterMap = new HashMap<>();
        filterMap.put("topUnit", topUnit);
        filterMap.put("userCode", userCode);
        filterMap.put("sendType", NotificationCenter.SEND_TYPE_INNER);
        filterMap.put("noticeStatus", SystemNotice.NOTICE_STATUS_UNREAD);

        if(StringUtils.isNotBlank(application)) {
            filterMap.put("applicationId", application);
        }

        return systemNoticeDao.countObjectByProperties(filterMap);
    }

    @Override
    public List<SystemNotice> listUserNotice(String topUnit, String application, String userCode,
                                              String noticeStatus, PageDesc pageDesc) {
        if(StringUtils.isBlank(topUnit) || StringUtils.isBlank(userCode)) {
            logger.warn("查询用户消息失败: topUnit或userCode为空");
            return List.of();
        }

        Map<String, Object> filterMap = new HashMap<>();
        filterMap.put("topUnit", topUnit);
        filterMap.put("userCode", userCode);
        filterMap.put("sendType", NotificationCenter.SEND_TYPE_INNER);

        if(StringUtils.isNotBlank(application)) {
            filterMap.put("applicationId", application);
        }

        if(StringUtils.isNotBlank(noticeStatus) && !"A".equals(noticeStatus)) {
            filterMap.put("noticeStatus", noticeStatus);
        }
        return systemNoticeDao.listObjectsByProperties(filterMap, pageDesc);
    }

    @Override
    public SystemNotice getSystemNoticeById(String noticeId, String userCode) {
        if(StringUtils.isBlank(noticeId) || StringUtils.isBlank(userCode)) {
            logger.warn("查询通知详情失败: noticeId或userCode为空");
            return null;
        }
        return systemNoticeDao.getObjectById(Map.of(
                "noticeId", noticeId,
                "userCode", userCode));
    }

    @Override
    public List<SystemNotice> listApplicationNotice(String topUnit, String applicationId,
                                                     String sendType, String noticeStatus, PageDesc pageDesc) {
        if(StringUtils.isBlank(topUnit) || StringUtils.isBlank(applicationId)) {
            logger.warn("查询应用消息失败: topUnit或applicationId为空");
            return List.of();
        }

        Map<String, Object> filterMap = new HashMap<>();
        filterMap.put("topUnit", topUnit);
        filterMap.put("applicationId", applicationId);

        if(StringUtils.isNotBlank(sendType)) {
            filterMap.put("sendType", sendType);
        }

        if(StringUtils.isNotBlank(noticeStatus) && !"A".equals(noticeStatus)) {
            filterMap.put("noticeStatus", noticeStatus);
        }

        return systemNoticeDao.listObjectsByProperties(filterMap, pageDesc);
    }

}
