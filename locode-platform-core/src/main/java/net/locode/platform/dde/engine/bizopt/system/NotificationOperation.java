package net.locode.platform.dde.engine.bizopt.system;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.foundation.po.SystemNotice;
import net.locode.platform.foundation.service.SystemNoticeManager;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.notification.NoticeMessage;
import net.locode.platform.framework.notification.NotificationCenter;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.List;

/**
 * type: notice
     * 消息与通知组件
 * 支持发送邮件和内部消息
 * @author codefan@sina.com
 */
@Service("notificationOperation")
public class NotificationOperation implements BizOperation { //notify

    private static final Logger logger = LoggerFactory.getLogger(NotificationOperation.class);

    @Autowired
    private NotificationCenter notificationCenter;

    @Autowired
    private SystemNoticeManager systemNoticeManager;

    @Autowired
    private MessageSource messageSource;
    /**
     * 消息发送操作
     * sendType: "发送类型：email(邮件) | inner(内部消息)，默认I",
     * userType: " 接收用户类别：system(系统内用户) | extra 系统外用户，系统外用户只能单个发送",
     * receivers: "接收用户代码列表，多个用逗号分隔或数组形式 ； userType = system",
     * subject: "消息主题",
     * content: "消息内容",
     * msgType: "消息类别: message 消息、 notify 通知、 warning 警告，默认msg"
     * optTag: "关联业务主键，String",
     * extraParams: "其他参数，任意类型，转换为字符串长度不超过500"
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 发送成功的消息数量
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);

        String sendType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "sendType", NotificationCenter.SEND_TYPE_INNER);
        String userType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "userType", "system");
        String subject = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "subject", null);
        if (StringUtils.isBlank(subject)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank", new Object[]{"subject"}, dataOptContext.getLocale()));
        }

        String content = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "content", null);
        if (StringUtils.isBlank(content)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank", new Object[]{"content"}, dataOptContext.getLocale()));
        }

        String msgType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "msgType", NoticeMessage.defaultMsgType);
        String topUnit = dataOptContext.fetchTopUnit();
        String sender = dataOptContext.getCurrentUserCode();
        NoticeMessage message = NoticeMessage.create()
                .typeOf(msgType)
                .subject(subject)
                .content(content)
                .topUnit(topUnit)
                .module(dataOptContext.getOptApiInfo().getModuleId())
                .application(dataOptContext.getOptApiInfo().getApplicationId())
                .method(dataOptContext.getOptApiInfo().getOptApiId())
                .tag(OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "optTag", null))
                .extParams(OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "extraParams", null));

        SystemNotice notify = createSystemNotify(sender,  message);
        notify.setSendType(sendType);
        int successed = 0, errorCount = 0;
        StringBuilder errorMsg = new StringBuilder();
        if ("system".equals(userType)) {
            List<String> receivers = OptNodeParamUtil.getStringListParam(bizOptNode, varTrans, "receivers");
            if (receivers == null || receivers.isEmpty()) {
                return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        messageSource.getMessage("error.701.field_is_blank", new Object[]{"receivers"}, dataOptContext.getLocale()));
            }
            for (String receiver : receivers) {
                notify.setUserCode(receiver);
                if(notificationCenter.isRegistered(sendType)){
                    ResponseData responseData = notificationCenter.sendMessageAppointedType(sendType, sender, receiver, message);
                    if (responseData.getCode() == 0) {
                        successed++;
                        notify.setNoticeStatus(SystemNotice.NOTICE_STATUS_SEND_SUCCEED);
                    } else {
                        errorCount++;
                        notify.setNoticeStatus(SystemNotice.NOTICE_STATUS_SEND_FAIL);
                        errorMsg.append("给：").append(receiver).append("发送消息时失败：").append(responseData.getMessage()).append(";");
                    }
                }else{
                    notify.setNoticeStatus(SystemNotice.NOTICE_STATUS_UNSENT);
                    successed++;
                }
                systemNoticeManager.saveSystemNotice(notify);
            }
        } else if ("extra".equals(userType)) {
            successed =1;
            notify.setUserCode("extra");
            if (StringUtils.isBlank(message.getExtraParams())) {
                return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        messageSource.getMessage("error.701.field_is_blank", new Object[]{"extraParams"}, dataOptContext.getLocale()));
            }
            notify.setNoticeStatus(SystemNotice.NOTICE_STATUS_UNSENT);
            systemNoticeManager.saveSystemNotice(notify);
        }
        return BizOptUtil.createResponseData(successed, errorCount,
                errorCount == 0 ? ResponseData.RESULT_OK : ResponseData.ERROR_PROCESS_FAILED,
                errorMsg.toString());
    }

    private SystemNotice createSystemNotify(String creator, NoticeMessage message) {
        SystemNotice notify = new SystemNotice();
        notify.setNoticeId(UuidOpt.getUuidAsString22());
        notify.setCreator(creator);
        notify.copyFromMsg(message);
        notify.setCreateTime(DatetimeOpt.currentUtilDate());
        notify.setNoticeTime(DatetimeOpt.currentUtilDate());
        return notify;
    }
}
