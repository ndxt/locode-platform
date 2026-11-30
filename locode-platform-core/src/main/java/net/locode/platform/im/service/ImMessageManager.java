package net.locode.platform.im.service;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.im.po.ImMessage;
import net.locode.platform.im.po.ImGroup;
import net.locode.platform.im.po.MsgPushDevice;

import java.util.List;

public interface ImMessageManager {
    record GroupCreation(ImGroup group, List<ImMessage> messages) {
    }

    GroupCreation createGroup(ImGroup group, List<String> initialUserCodes);

    void registerUserDevice(MsgPushDevice device);

    void openPrivateConversation(String currentUser, String otherUser);

    /**
     * 发送单聊消息
     * @param message 消息类型（text/image/file等）
     * @return 消息对象
     */
    ImMessage sendChatMessage(ImMessage  message);

    /**
     * 发送群聊消息
     * @param message 消息类型（text/image/file等）
     * @return 发送的消息列表（每个群成员一条）
     */
    List<ImMessage> sendGroupMessage(ImMessage  message);

    /**
     * 发送系统消息
     * @param receiver 接收人
     * @param content 消息内容
     * @return 消息对象
     */
    ImMessage sendSystemMessage(String receiver, String content);

    /**
     * 机器人向单个用户发消息（如生成的一次性表单 pageId、文本回复）
     * <p>
     * 发送方固定为机器人账号，不校验机器人是否为好友/群成员。
     * @param receiver 接收人 userCode
     * @param contentType 消息内容类型（text/json/genPage 等）
     * @param content 消息内容
     * @return 消息对象
     */
    ImMessage sendBotMessage(String receiver, String contentType, String content);

    /**
     * 机器人向群发消息（每个群成员一条）
     * @param groupId 群ID
     * @param contentType 消息内容类型
     * @param content 消息内容
     * @return 发送给各成员的消息列表
     */
    List<ImMessage> sendBotGroupMessage(String groupId, String contentType, String content);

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
     * @param receiver 当前接收人
     * @param pageDesc 分页信息
     * @return 消息列表
     */
    List<ImMessage> listGroupMessages(String groupId, String receiver, PageDesc pageDesc);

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
    ImMessage getLastGroupMessage(String groupId, String receiver);

    /**
     * 根据ID获取消息
     * @param msgId 消息ID
     * @return 消息对象
     */
    ImMessage getMessageById(String msgId);

    /**
     * 获取会话列表（私聊+群聊，按最后消息时间倒序）
     * @param currentUser 当前用户
     * @param pageDesc 分页信息
     * @return 会话列表
     */
    JSONArray listConversations(String currentUser, PageDesc pageDesc);

    /**
     * 统计当前用户所有未读消息总数
     * @param receiver 接收人
     * @return 未读消息总数
     */
    int countAllUnreadMessages(String receiver);
}
