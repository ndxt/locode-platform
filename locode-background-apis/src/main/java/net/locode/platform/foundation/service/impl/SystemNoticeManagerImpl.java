package net.locode.platform.foundation.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.DoubleAspect;
import net.locode.platform.foundation.dao.SystemNoticeDao;
import net.locode.platform.foundation.po.SystemNotice;
import net.locode.platform.foundation.service.SystemNoticeManager;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.notification.NoticeMessage;
import net.locode.platform.framework.notification.NotificationCenter;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collection;

/**
 * 系统通知管理服务实现
 * 实现MessageSender接口，将消息保存到数据库
 * @author codefan@sina.com
 */
@Service("systemNotifyManager")
@Transactional
public class SystemNoticeManagerImpl implements SystemNoticeManager {

    private static final Logger logger = LoggerFactory.getLogger(SystemNoticeManagerImpl.class);

    private static final String SEND_STATUS_SUCCESS = "S";
    private static final String READ_STATUS_UNREAD = "U";

    @Autowired
    private SystemNoticeDao systemNoticeDao;


    public ResponseData sendMessage(String sender, String receiver, NoticeMessage message) {
        if(StringUtils.isBlank(receiver)){
            logger.warn("Receiver is empty, skip sending message");
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    "接收人不能为空");
        }

        try {
            SystemNotice notify = createSystemNotify(sender, receiver, message);
            systemNoticeDao.saveNewObject(notify);

            logger.debug("Message saved to database: notifyId={}, receiver={}",
                    notify.getNoticeId(), receiver);

            return ResponseData.makeSuccessResponse("消息发送成功");
        } catch (Exception e) {
            logger.error("Failed to save message to database", e);
            return ResponseData.makeErrorMessage(ResponseData.ERROR_INTERNAL_SERVER_ERROR,
                    "保存消息失败: " + e.getMessage());
        }
    }


    public ResponseData sendMessage(String sender, Collection<String> receivers, NoticeMessage message) {
        if(receivers == null || receivers.isEmpty()){
            logger.warn("Receivers is empty, skip sending message");
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    "接收人列表不能为空");
        }

        int successCount = 0;
        int failCount = 0;
        StringBuilder errors = new StringBuilder();
        SystemNotice notify = createSystemNotify(sender, "receiver", message);
        for(String receiver : receivers){
            if(StringUtils.isBlank(receiver)){
                continue;
            }
            try {
                notify.setUserCode(receiver);
                systemNoticeDao.saveNewObject(notify);
                successCount++;
            } catch (Exception e) {
                failCount++;
                errors.append(receiver).append(":").append(e.getMessage()).append("; ");
                logger.error("Failed to save message for receiver: {}", receiver, e);
            }
        }

        logger.debug("Batch message saved: total={}, success={}, fail={}",
                receivers.size(), successCount, failCount);

        if(failCount == 0){
            return ResponseData.makeSuccessResponse("成功发送" + successCount + "条消息");
        } else if(successCount == 0){
            return ResponseData.makeErrorMessage(ResponseData.ERROR_INTERNAL_SERVER_ERROR,
                    "全部发送失败: " + errors);
        } else {
            return ResponseData.makeErrorMessageWithData(
                    errors.toString(),
                    ResponseData.ERROR_PROCESS_FAILED,
                    "部分发送成功，成功" + successCount + "条，失败" + failCount + "条");
        }
    }


    public ResponseData broadcastMessage(String sender, NoticeMessage message, DoubleAspect userInline) {
        logger.warn("Broadcast message is not implemented yet");
        return ResponseData.makeErrorMessage(ResponseData.ERROR_METHOD_DISABLED,
                "广播消息功能暂未实现");
    }

    private SystemNotice createSystemNotify(String sender, String receiver, NoticeMessage message) {
        SystemNotice notify = new SystemNotice();
        notify.setNoticeId(UuidOpt.getUuidAsString32());
        notify.setSendUser(sender);
        notify.setUserCode(receiver);
        notify.setSendType(NotificationCenter.SEND_TYPE_INNER);
        notify.setNoticeStatus(SEND_STATUS_SUCCESS);
        notify.setNoticeTime(DatetimeOpt.currentUtilDate());
        notify.copyFromMsg(message);
        notify.setCreateTime(DatetimeOpt.currentUtilDate());
        return notify;
    }
}
