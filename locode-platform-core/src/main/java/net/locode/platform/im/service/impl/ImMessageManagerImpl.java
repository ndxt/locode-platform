package net.locode.platform.im.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.im.dao.*;
import net.locode.platform.im.po.ImGroup;
import net.locode.platform.im.po.ImMessage;
import net.locode.platform.im.po.MsgPushDevice;
import net.locode.platform.im.service.ImGroupManager;
import net.locode.platform.im.service.ImMessageManager;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;

@Service
@Transactional
public class ImMessageManagerImpl implements ImMessageManager {

    //private static final Logger logger = LoggerFactory.getLogger(ImMessageManagerImpl.class);
    /**
     * 机器人账号 userCode，需在 F_USER_INFO 中预置（USER_TYPE='S' 系统内置）
     */
    public static final String BOT_USER_CODE = "__im_bot__";

    /**
     * 机器人显示名称
     */
    public static final String BOT_DISPLAY_NAME = "AI 助手";


    @Autowired
    private ImMessageDao imMessageDao;

    @Autowired
    private ImGroupMemberDao imGroupMemberDao;

    @Autowired
    private ImGroupManager imGroupManager;

    @Autowired
    private ImConversationDao imConversationDao;

    @Autowired
    private UserInfoDao userInfoDao;

    @Autowired
    private MsgPushDeviceDao msgPushDeviceDao;

    @Override
    public GroupCreation createGroup(ImGroup group, List<String> initialUserCodes) {
        ImGroup created = imGroupManager.createGroup(group, initialUserCodes);
        UserInfo creator = userInfoDao.getUserByCode(created.getCreator());
        if (creator == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.im_creator_not_found"));
        }
        ImMessage notice = new ImMessage();
        notice.setGroupId(created.getGroupId());
        notice.setSender(created.getCreator());
        notice.setContentType("text");
        String creatorName = StringUtils.defaultIfBlank(creator.getUserName(), created.getCreator());
        notice.setContent(I18nSupport.getMessage("im.group_created_message", creatorName));
        List<String> members = imGroupManager.listGroupMemberUserCodes(created.getGroupId());
        return new GroupCreation(created, saveGroupMessages(notice, creator, members, created.getGroupName()));
    }

    @Override
    public void registerUserDevice(MsgPushDevice device) {
        // 验证用户存在性
        UserInfo user = userInfoDao.getUserByCode(device.getUserCode());
        if (user == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.604.im_user_not_found"));
        }
        // 验证设备存在性
        msgPushDeviceDao.saveMsgPushDevice( device);
    }

    @Override
    public void openPrivateConversation(String currentUser, String otherUser) {
        UserInfo peer = StringUtils.isBlank(otherUser) ? null : userInfoDao.getUserByCode(otherUser);
        if (StringUtils.isBlank(currentUser) || peer == null || !otherUser.equals(peer.getUserCode())
                || !ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(peer.getUserStatus())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.604.im_user_not_found"));
        }
        imConversationDao.createConversationIfAbsent(currentUser, "C", peer.getUserCode(), peer.getUserName(),
            DatetimeOpt.currentUtilDate());
    }

    @Override
    public ImMessage sendChatMessage(ImMessage  message) {
        if (StringUtils.isBlank(message.getSender()) || StringUtils.isBlank(message.getReceiver())
                || StringUtils.isBlank(message.getContent())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_sender_receiver_content_required"));
        }

        // 验证用户存在性
        UserInfo senderUser = userInfoDao.getUserByCode(message.getSender());
        UserInfo receiverUser = userInfoDao.getUserByCode(message.getReceiver());
        if (senderUser == null || receiverUser == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_sender_or_receiver_not_found"));
        }
        message.setMsgType("C");
        message.setSenderName(senderUser.getUserName());
        if(StringUtils.isBlank(message.getContentType()))
            message.setContentType("text");
        message.setMsgState("U");
        Date now = DatetimeOpt.currentUtilDate();
        message.setSendTime(now);
        imMessageDao.saveMessage(message);

        // 更新双方会话摘要
        String preview = truncate(message.getContent(), 500);
        upsertConversation(message.getSender(), "C", message.getReceiver(),
            receiverUser.getUserName(), preview, now, message.getContentType(), false);
        upsertConversation(message.getReceiver(), "C", message.getSender(),
            senderUser.getUserName(), preview, now, message.getContentType(), true);

        return message;
    }

    @Override
    public List<ImMessage> sendGroupMessage(ImMessage gpMessage) {
        if (StringUtils.isBlank(gpMessage.getSender()) || StringUtils.isBlank(gpMessage.getGroupId())
                || StringUtils.isBlank(gpMessage.getContent())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_sender_group_content_required"));
        }
        List<String> memberUserCodes = imGroupManager.listGroupMemberUserCodes(gpMessage.getGroupId());
        if (!memberUserCodes.contains(gpMessage.getSender())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_not_group_member_send"));
        }
        UserInfo senderUser = userInfoDao.getUserByCode(gpMessage.getSender());
        if (senderUser == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_sender_not_found"));
        }
        ImGroup group = imGroupManager.getGroupById(gpMessage.getGroupId());
        String groupName = group != null ? group.getGroupName() : gpMessage.getGroupId();
        return saveGroupMessages(gpMessage, senderUser, memberUserCodes, groupName);
    }

    private List<ImMessage> saveGroupMessages(ImMessage gpMessage, UserInfo senderUser,
                                              List<String> memberUserCodes, String groupName) {
        List<ImMessage> messages = new ArrayList<>();
        Date now = DatetimeOpt.currentUtilDate();
        gpMessage.setMsgType("G");
        gpMessage.setContentType(StringUtils.isBlank(gpMessage.getContentType()) ? "text" : gpMessage.getContentType());
        gpMessage.setMsgState("R");
        gpMessage.setSenderName(senderUser.getUserName());
        gpMessage.setReceiver(gpMessage.getSender());
        gpMessage.setSendTime(now);
        gpMessage.setReadTime(now);
        imMessageDao.saveMessage(gpMessage);
        messages.add(gpMessage);
        // 为每个群成员创建一条消息记录
        for (String memberUserCode : memberUserCodes) {
            if(memberUserCode.equals(gpMessage.getSender())) continue;
            ImMessage message = new ImMessage();
            message.setMsgId(UuidOpt.getUuidAsString32());
            message.setMsgType("G");
            message.setGroupId(gpMessage.getGroupId());
            message.setSender(gpMessage.getSender());
            message.setSenderName(senderUser.getUserName());
            message.setReceiver(memberUserCode);
            message.setContent(gpMessage.getContent());
            message.setContentType(gpMessage.getContentType());
            // 发送人自己的消息标记为已读，其他人标记为未读
            message.setMsgState("U");
            message.setSendTime(now);
            imMessageDao.saveMessage(message);
            messages.add(message);
        }

        // 更新所有群成员的会话摘要
        String preview = truncate(gpMessage.getContent(), 500);
        upsertConversation(gpMessage.getSender(), "G", gpMessage.getGroupId(),
            groupName, preview, now, gpMessage.getContentType(), false);
        for (String memberUserCode : memberUserCodes) {
            if (memberUserCode.equals(gpMessage.getSender())) continue;
            upsertConversation(memberUserCode, "G", gpMessage.getGroupId(),
                groupName, preview, now, gpMessage.getContentType(), true);
        }

        return messages;
    }

    @Override
    public ImMessage sendSystemMessage(String receiver, String content) {
        if (StringUtils.isBlank(receiver) || StringUtils.isBlank(content)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_receiver_content_required"));
        }

        ImMessage message = new ImMessage();
        message.setMsgId(UuidOpt.getUuidAsString32());
        message.setMsgType("S");
        message.setSender("SYSTEM");
        message.setSenderName("系统消息");
        message.setReceiver(receiver);
        message.setContent(content);
        message.setContentType("text");
        message.setMsgState("U");
        Date now = DatetimeOpt.currentUtilDate();
        message.setSendTime(now);

        imMessageDao.saveMessage(message);
        return message;
    }

    @Override
    public ImMessage sendBotMessage(String receiver, String contentType, String content) {
        if (StringUtils.isBlank(receiver) || StringUtils.isBlank(content)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_receiver_content_required"));
        }
        ImMessage message = new ImMessage();
        message.setMsgId(UuidOpt.getUuidAsString32());
        message.setMsgType("C");
        message.setSender(ImMessageManagerImpl.BOT_USER_CODE);
        message.setSenderName(ImMessageManagerImpl.BOT_DISPLAY_NAME);
        message.setReceiver(receiver);
        message.setContent(content);
        message.setContentType(StringUtils.isBlank(contentType) ? "text" : contentType);
        message.setMsgState("U");
        Date now = DatetimeOpt.currentUtilDate();
        message.setSendTime(now);
        imMessageDao.saveMessage(message);

        // 更新接收方会话摘要（机器人会话）
        String preview = truncate(content, 500);
        upsertConversation(receiver, "C", ImMessageManagerImpl.BOT_USER_CODE,
                ImMessageManagerImpl.BOT_DISPLAY_NAME, preview, now, message.getContentType(), true);
        return message;
    }

    @Override
    public List<ImMessage> sendBotGroupMessage(String groupId, String contentType, String content) {
        if (StringUtils.isBlank(groupId) || StringUtils.isBlank(content)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_sender_group_content_required"));
        }
        List<String> memberUserCodes = imGroupManager.listGroupMemberUserCodes(groupId);
        List<ImMessage> messages = new ArrayList<>();
        Date now = DatetimeOpt.currentUtilDate();
        String type = StringUtils.isBlank(contentType) ? "text" : contentType;
        ImGroup group = imGroupManager.getGroupById(groupId);
        String groupName = group != null ? group.getGroupName() : groupId;
        String preview = truncate(content, 500);

        for (String memberUserCode : memberUserCodes) {
            ImMessage message = new ImMessage();
            message.setMsgId(UuidOpt.getUuidAsString32());
            message.setMsgType("G");
            message.setGroupId(groupId);
            message.setSender(ImMessageManagerImpl.BOT_USER_CODE);
            message.setSenderName(ImMessageManagerImpl.BOT_DISPLAY_NAME);
            message.setReceiver(memberUserCode);
            message.setContent(content);
            message.setContentType(type);
            message.setMsgState("U");
            message.setSendTime(now);
            imMessageDao.saveMessage(message);
            messages.add(message);
            upsertConversation(memberUserCode, "G", groupId,
                groupName, preview, now, type, true);
        }
        return messages;
    }

    @Override
    public void markMessageAsRead(String msgId) {
        if (StringUtils.isBlank(msgId)) {
            return;
        }
        imMessageDao.updateMessageState(msgId, "R");
    }

    @Override
    public void markChatMessagesAsRead(String receiver, String sender) {
        if (StringUtils.isBlank(receiver) || StringUtils.isBlank(sender)) {
            return;
        }
        imMessageDao.markMessagesAsRead(receiver, sender, DatetimeOpt.currentUtilDate());
        imConversationDao.resetUnreadCount(receiver, "C", sender);
    }

    @Override
    public void markGroupMessagesAsRead(String groupId, String receiver) {
        if (StringUtils.isBlank(groupId) || StringUtils.isBlank(receiver)) {
            return;
        }
        imMessageDao.markGroupMessagesAsRead(groupId, receiver, DatetimeOpt.currentUtilDate());
        imGroupMemberDao.updateLastReadTime(groupId, receiver, DatetimeOpt.currentUtilDate());
        imConversationDao.resetUnreadCount(receiver, "G", groupId);
    }

    @Override
    public JSONArray listChatMessages(String sender, String receiver, PageDesc pageDesc) {
        if (StringUtils.isBlank(sender) || StringUtils.isBlank(receiver)) {
            return new JSONArray();
        }
        return imMessageDao.listChatMessages(sender, receiver, pageDesc);
    }

    @Override
    public List<ImMessage> listGroupMessages(String groupId, String receiver, PageDesc pageDesc) {
        if (StringUtils.isBlank(groupId) || StringUtils.isBlank(receiver)) {
            return new ArrayList<>();
        }
        return imMessageDao.listGroupMessages(groupId, receiver, pageDesc);
    }

    @Override
    public List<ImMessage> listUnreadMessages(String receiver) {
        if (StringUtils.isBlank(receiver)) {
            return new ArrayList<>();
        }
        return imMessageDao.listUnreadMessages(receiver);
    }

    @Override
    public int countUnreadMessages(String receiver, String sender) {
        if (StringUtils.isBlank(receiver) || StringUtils.isBlank(sender)) {
            return 0;
        }
        return imMessageDao.countUnreadMessages(receiver, sender);
    }

    @Override
    public int countUnreadGroupMessages(String groupId, String receiver) {
        if (StringUtils.isBlank(groupId) || StringUtils.isBlank(receiver)) {
            return 0;
        }
        return imMessageDao.countUnreadGroupMessages(groupId, receiver);
    }

    @Override
    public Object getLastMessage(String sender, String receiver) {
        if (StringUtils.isBlank(sender) || StringUtils.isBlank(receiver)) {
            return null;
        }
        return imMessageDao.getLastMessage(sender, receiver);
    }

    @Override
    public ImMessage getLastGroupMessage(String groupId, String receiver) {
        if (StringUtils.isAnyBlank(groupId, receiver)) {
            return null;
        }
        return imMessageDao.getLastGroupMessage(groupId, receiver);
    }

    @Override
    public ImMessage getMessageById(String msgId) {
        if (StringUtils.isBlank(msgId)) {
            return null;
        }
        return imMessageDao.getObjectById(msgId);
    }

    @Override
    public JSONArray listConversations(String currentUser, PageDesc pageDesc) {
        if (StringUtils.isBlank(currentUser)) {
            return new JSONArray();
        }
        return imConversationDao.listConversations(currentUser, pageDesc);
    }

    @Override
    public int countAllUnreadMessages(String receiver) {
        if (StringUtils.isBlank(receiver)) {
            return 0;
        }
        return imConversationDao.sumUnreadCount(receiver);
    }

    private void upsertConversation(String userCode, String convType, String targetId,
                                    String targetName, String lastMsgContent,
                                    Date lastMsgTime, String lastMsgType,
                                    boolean incrementUnread) {
        imConversationDao.createConversationIfAbsent(userCode, convType, targetId, targetName, lastMsgTime);
        imConversationDao.recordConversationMessage(userCode, convType, targetId, targetName, lastMsgContent,
            lastMsgTime, lastMsgType, incrementUnread);
    }

    private static String truncate(String content, int maxLen) {
        if (content == null) return null;
        return content.length() <= maxLen ? content : content.substring(0, maxLen);
    }
}
