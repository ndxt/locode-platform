package net.locode.platform.framework.notification;

import net.locode.platform.framework.common.ResponseData;

/**
 * 系统的内置的通知中心bean名称为  notificationCenter
 * 在使用的地方 只要添加如下代码
        /@ Resource
        /@ NotNull
        private NotificationCenter notificationCenter;
         就可以使用，注意：去掉@后的空格
         通知中心内置了两个发送消息的方法
         sendType "I"
        /@ Resource(name = "InnerMessageManager")
        /@ NotNull
        private MessageSender innerMessageSender;

        sendType "I"
        /@ Resource(name = "emailMessageSender")
        /@ NotNull
        private MessageSender emailMessageSender;
 * @author codefan
 */
public interface NotificationCenter extends MessageSender {
    String SEND_TYPE_MAIL = "email";
    String SEND_TYPE_INNER = "inner";

    /**
     * 判断是否已经注册了指定的发送消息方式
     * @param sendType String
     * @return boolean
     */
    boolean isRegistered(String sendType);
    /**
     * 注册新的发送消息通知
     *
     * @param sendType String 发送类型
     * @param sender   MessageSender
     */
    void registerMessageSender(String sendType, MessageSender sender);

    /**
     * 设置默认的发送通知内部
     *
     * @param sendType 发送类型
     */
    void setDefaultSendType(String sendType);

    /**
     * 发送内部系统通知，通过自定的方式 发送
     * @param noticeType 通知方式
     * @param sender     发送人内部用户编码
     * @param receiver   接收人内部用户编码
     * @param message 消息主体
     * @return "OK" 表示成功，其他的为错误信息
     */
    ResponseData sendMessageAppointedType(String noticeType, String sender, String receiver, NoticeMessage message);




}
