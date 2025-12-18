package net.locode.platform.framework.notification;

import lombok.Setter;
import net.locode.platform.framework.common.ResponseData;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.Map;

/**
 * 通知中心实现，所有的消息通过此类进行发送，消息中心会通过接收用户设置的消息接收方式自行决定使用哪种消息发送方式
 */
@Service
@Transactional
public class NotificationCenterImpl implements NotificationCenter {

    private static final Logger logger = LoggerFactory.getLogger(NotificationCenterImpl.class);

    protected Map<String, MessageSender> msgSenders = new HashMap<>();
    /**
     * 记录发送消息日志，永远不要打开，除非用于调试
     */
    @Setter
    protected MessageSender defaultMsgSender;


    public NotificationCenterImpl() {
    }

    /**
     * 这个通过spring注入
     */
    public void initDummyMsgSenders() {
        msgSenders.put("dummy", DummyMessageSenderImpl.instance);
        defaultMsgSender = DummyMessageSenderImpl.instance;
    }

    @Override
    public boolean isRegistered(String sendType) {
        return msgSenders.containsKey(sendType);
    }

    /**
     * 如果 MessageSender 是spring托管类请
     * MessageSender msgManager =
     * ContextLoaderListener.getCurrentWebApplicationContext().
     * getBean("optLogManager",  OperationLogWriter.class);
     * // 这个地方不能直接用 this， this不是spring管理的bean，必须从容器中获取托管的 bean
     * notificationCenter.registerMessageSender("type",msgManager);
     */
    @Override
    public void registerMessageSender(String sendType, MessageSender sender){
        if( sender != this) {
            msgSenders.put(sendType, sender);
        }
    }

    @Override
    public void setDefaultSendType(String sendType){
        MessageSender ms = msgSenders.get(sendType);
        if(ms!=null) {
            defaultMsgSender = ms;
        }
    }

    @Override
    public ResponseData sendMessageAppointedType(String noticeType, String sender, String receiver, NoticeMessage message) {
        return realSendMessage(msgSenders.get(noticeType), sender, receiver, message);

    }

    /**
     * 根据用户设定的方式发送消息
     * @param sender     发送人内部用户编码
     * @param receiver   接收人内部用户编码
     * @param message 消息主题
     * @return 结果
     */
    @Override
    public ResponseData sendMessage(String sender, String receiver, NoticeMessage message) {
        return realSendMessage(defaultMsgSender, sender, receiver,message);
    }

    /**
     * 发送通知中心消息
     * @param messageSender 真正的消息发送器
     * @param sender     发送人内部用户编码
     * @param receiver   接收人内部用户编码
     * @param message 消息主题
     * @return 结果信息
     */
    protected static ResponseData realSendMessage(MessageSender messageSender, String sender, String receiver, NoticeMessage message ) {
        if (null == messageSender) {
            String errorText = "找不到消息发送器，请检查Spring中的配置和数据字典 WFNotice中的配置是否一致";
            logger.error(errorText);
            return ResponseData.makeErrorMessage(ResponseData.ERROR_SYSTEM_CONFIG, errorText);
        }

        try {
            return messageSender.sendMessage(sender, receiver, message);
        } catch (Exception e) {
            String errorText = messageSender.getClass().getName() + "发送通知失败，异常信息 " + e.getMessage();
            logger.error(errorText,e);
            return ResponseData.makeErrorMessage(ResponseData.HTTP_INTERNAL_SERVER_ERROR, errorText);
        }
    }


}
