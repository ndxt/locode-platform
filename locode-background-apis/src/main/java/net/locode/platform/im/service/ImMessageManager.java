package net.locode.platform.im.service;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.im.po.ImMessage;

import java.util.Date;
import java.util.List;

public interface ImMessageManager {

    /**
     * 发送单聊消息
     * @param sender 发送人
     * @param receiver 接收人
     * @param content 消息内容
     * @param contentType 消息类型（text/image/file等）
     * @return 消息对象
     */
    ImMessage sendChatMessage(String sender, String receiver, String content, String contentType);

    /**
     * 发送群聊消息
     * @param sender 发送人
     * @param groupId 群组ID
     * @param content 消息内容
     * @param contentType 消息类型
     * @return 发送的消息列表（每个群成员一条）
     */
    List<ImMessage> sendGroupMessage(String sender, String groupId, String content, String contentType);

    /**
     * 发送系统消息
     * @param receiver 接收人
     * @param content 消息内容
     * @return 消息对象
     */
    ImMessage sendSystemMessage(String receiver, String content);

    /**
     * 标记消息为已读
     * @param msgId 消息ID
     */
    void markMessageAsRead(String msgId);

    /**
     * 标记与某人的所有消息为已读
     * @param receiver 接收人
     * @param sender 发送人
     */
    void markChatMessagesAsRead(String receiver, String sender);

    /**
     * 标记群聊消息为已读
     * @param groupId 群组ID
     * @param receiver 接收人
     */
    void markGroupMessagesAsRead(String groupId, String receiver);

    /**
     * 获取单聊消息列表
     * @param sender 发送人
     * @param receiver 接收人
     * @param pageDesc 分页信息
     * @return 消息列表
     */
    JSONArray listChatMessages(String sender, String receiver, PageDesc pageDesc);

    /**
     * 获取群聊消息列表
     * @param groupId 群组ID
     * @param pageDesc 分页信息
     * @return 消息列表
     */
    List<ImMessage> listGroupMessages(String groupId, PageDesc pageDesc);

    /**
     * 获取未读消息列表
     * @param receiver 接收人
     * @return 未读消息列表
     */
    List<ImMessage> listUnreadMessages(String receiver);

    /**
     * 统计未读消息数量
     * @param receiver 接收人
     * @param sender 发送人
     * @return 未读消息数量
     */
    int countUnreadMessages(String receiver, String sender);

    /**
     * 统计群聊未读消息数量
     * @param groupId 群组ID
     * @param receiver 接收人
     * @return 未读消息数量
     */
    int countUnreadGroupMessages(String groupId, String receiver);

    /**
     * 获取最后一条消息
     * @param sender 发送人
     * @param receiver 接收人
     * @return 最后一条消息
     */
    Object getLastMessage(String sender, String receiver);

    /**
     * 获取群聊最后一条消息
     * @param groupId 群组ID
     * @return 最后一条消息
     */
    ImMessage getLastGroupMessage(String groupId);

    /**
     * 根据ID获取消息
     * @param msgId 消息ID
     * @return 消息对象
     */
    ImMessage getMessageById(String msgId);
}
