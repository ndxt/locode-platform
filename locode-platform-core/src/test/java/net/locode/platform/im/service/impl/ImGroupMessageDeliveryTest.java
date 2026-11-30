package net.locode.platform.im.service.impl;

import net.locode.platform.im.controller.ImWebSocketController;
import net.locode.platform.im.dao.ImConversationDao;
import net.locode.platform.im.dao.ImGroupDao;
import net.locode.platform.im.dao.ImGroupMemberDao;
import net.locode.platform.im.dao.ImMessageDao;
import net.locode.platform.im.po.ImGroup;
import net.locode.platform.im.po.ImGroupMember;
import net.locode.platform.im.po.ImMessage;
import net.locode.platform.im.service.ImMessageManager;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.dao.WorkGroupDao;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.po.WorkGroup;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.messaging.simp.user.SimpUser;
import org.springframework.messaging.simp.user.SimpUserRegistry;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.stream.Collectors;

class ImGroupMessageDeliveryTest {

    private static final String GROUP_ID = "group";
    private static final String CLIENT_PARAMS = "{\"clientMsgId\":\"attempt-1\"}";

    private final ImGroupDao groupDao = Mockito.mock(ImGroupDao.class);
    private final ImGroupMemberDao imMembers = Mockito.mock(ImGroupMemberDao.class);
    private final WorkGroupDao workMembers = Mockito.mock(WorkGroupDao.class);
    private final UserUnitDao unitMembers = Mockito.mock(UserUnitDao.class);
    private final ImMessageDao messages = Mockito.mock(ImMessageDao.class);
    private final ImConversationDao conversations = Mockito.mock(ImConversationDao.class);
    private final SimpMessagingTemplate socket = Mockito.mock(SimpMessagingTemplate.class);
    private final ImWebSocketController controller = new ImWebSocketController();

    @BeforeEach
    void wireDelivery() {
        ImGroupManagerImpl groups = new ImGroupManagerImpl();
        ReflectionTestUtils.setField(groups, "imGroupDao", groupDao);
        ReflectionTestUtils.setField(groups, "imGroupMemberDao", imMembers);
        ReflectionTestUtils.setField(groups, "workGroupDao", workMembers);
        ReflectionTestUtils.setField(groups, "userUnitDao", unitMembers);

        UserInfoDao users = Mockito.mock(UserInfoDao.class);
        UserInfo alice = new UserInfo();
        alice.setUserName("Alice");
        Mockito.when(users.getUserByCode("alice")).thenReturn(alice);
        Mockito.doAnswer(invocation -> {
            ImMessage message = invocation.getArgument(0);
            if (message.getMsgId() == null) {
                message.setMsgId("sender-message");
            }
            return null;
        }).when(messages).saveMessage(Mockito.any(ImMessage.class));

        ImMessageManagerImpl manager = new ImMessageManagerImpl();
        ReflectionTestUtils.setField(manager, "imGroupManager", groups);
        ReflectionTestUtils.setField(manager, "imMessageDao", messages);
        ReflectionTestUtils.setField(manager, "imConversationDao", conversations);
        ReflectionTestUtils.setField(manager, "userInfoDao", users);

        SimpUserRegistry online = Mockito.mock(SimpUserRegistry.class);
        Mockito.when(online.getUser("bob")).thenReturn(Mockito.mock(SimpUser.class));
        ImMessageSenderImpl sender = new ImMessageSenderImpl();
        ReflectionTestUtils.setField(sender, "imMessageManager", manager);
        ReflectionTestUtils.setField(sender, "simpMessagingTemplate", socket);
        ReflectionTestUtils.setField(sender, "simpUserRegistry", online);
        ReflectionTestUtils.setField(controller, "imMessageSender", sender);
    }

    @ParameterizedTest
    @ValueSource(strings = {"W", "U", "G"})
    void sendsAsAuthenticatedMemberToEachRecipientAndAcknowledgesPersistedMessage(String kind) {
        group(kind);
        switch (kind) {
            case "W" -> Mockito.when(workMembers.listGroupMember(GROUP_ID))
                    .thenReturn(List.of(workMember("alice"), workMember("bob")));
            case "U" -> Mockito.when(unitMembers.listActiveUnitUsers("tenant", GROUP_ID))
                    .thenReturn(List.of(unitMember("alice"), unitMember("bob"), unitMember("bob")));
            case "G" -> Mockito.when(imMembers.listGroupMembers(GROUP_ID))
                    .thenReturn(List.of(imMember("alice"), imMember("bob")));
            default -> throw new IllegalArgumentException(kind);
        }

        controller.handleGroupMessage(GROUP_ID, outgoing(), () -> "alice");

        ArgumentCaptor<ImMessage> saved = ArgumentCaptor.forClass(ImMessage.class);
        Mockito.verify(messages, Mockito.times(2)).saveMessage(saved.capture());
        var copies = saved.getAllValues().stream()
                .collect(Collectors.toMap(ImMessage::getReceiver, message -> message));
        Assertions.assertEquals("R", copies.get("alice").getMsgState());
        Assertions.assertEquals("U", copies.get("bob").getMsgState());
        Assertions.assertEquals("Alice", copies.get("bob").getSenderName());
        Assertions.assertEquals(GROUP_ID, copies.get("bob").getGroupId());
        Assertions.assertEquals("G", copies.get("alice").getMsgType());
        Mockito.verify(socket).convertAndSendToUser("bob", "/queue/messages", copies.get("bob"));

        ArgumentCaptor<ImMessage> receipt = ArgumentCaptor.forClass(ImMessage.class);
        Mockito.verify(socket).convertAndSendToUser(Mockito.eq("alice"), Mockito.eq("/queue/receipts"),
                receipt.capture());
        Assertions.assertEquals("R", receipt.getValue().getMsgType());
        Assertions.assertEquals("sender-message", receipt.getValue().getMsgId());
        Assertions.assertEquals(GROUP_ID, receipt.getValue().getGroupId());
        Assertions.assertEquals(CLIENT_PARAMS, receipt.getValue().getExtraParams());
    }

    @Test
    void rejectsNonMemberWithoutSavingAndReturnsCorrelatedError() {
        group("W");
        Mockito.when(workMembers.listGroupMember(GROUP_ID)).thenReturn(List.of(workMember("bob")));

        controller.handleGroupMessage(GROUP_ID, outgoing(), () -> "outsider");

        Mockito.verifyNoInteractions(messages, conversations, imMembers);
        ArgumentCaptor<ImMessage> error = ArgumentCaptor.forClass(ImMessage.class);
        Mockito.verify(socket).convertAndSendToUser(Mockito.eq("outsider"), Mockito.eq("/queue/errors"),
                error.capture());
        Mockito.verifyNoMoreInteractions(socket);
        Assertions.assertEquals("E", error.getValue().getMsgType());
        Assertions.assertEquals(GROUP_ID, error.getValue().getGroupId());
        Assertions.assertNull(error.getValue().getReceiver());
        Assertions.assertEquals(CLIENT_PARAMS, error.getValue().getExtraParams());
    }

    @Test
    void postCommitRealtimeFailureDoesNotFailGroupCreationOrStopOtherDeliveries() {
        ImGroup group = new ImGroup();
        group.setGroupId(GROUP_ID);
        ImMessage bob = new ImMessage();
        bob.setReceiver("bob");
        ImMessage alice = new ImMessage();
        alice.setReceiver("alice");
        ImMessageManager manager = Mockito.mock(ImMessageManager.class);
        Mockito.when(manager.createGroup(group, List.of("bob")))
                .thenReturn(new ImMessageManager.GroupCreation(group, List.of(bob, alice)));
        ImMessageSenderImpl sender = new ImMessageSenderImpl();
        ReflectionTestUtils.setField(sender, "imMessageManager", manager);
        ReflectionTestUtils.setField(sender, "simpMessagingTemplate", socket);
        Mockito.doThrow(new IllegalStateException("socket interrupted"))
                .when(socket).convertAndSendToUser("bob", "/queue/messages", bob);

        Assertions.assertSame(group, sender.createGroup(group, List.of("bob")));

        Mockito.verify(socket).convertAndSendToUser("alice", "/queue/messages", alice);
    }

    private void group(String kind) {
        ImGroup group = new ImGroup();
        group.setGroupId(GROUP_ID);
        group.setGroupType(kind);
        group.setGroupName("Team");
        group.setTopUnit("tenant");
        Mockito.when(groupDao.getGroupById(GROUP_ID)).thenReturn(group);
    }

    private static WorkGroup workMember(String code) {
        WorkGroup member = new WorkGroup();
        member.setGroupId(GROUP_ID);
        member.setUserCode(code);
        return member;
    }

    private static UserUnit unitMember(String code) {
        UserUnit member = new UserUnit();
        member.setUnitCode(GROUP_ID);
        member.setUserCode(code);
        return member;
    }

    private static ImGroupMember imMember(String code) {
        ImGroupMember member = new ImGroupMember();
        member.setGroupId(GROUP_ID);
        member.setUserCode(code);
        return member;
    }

    private static ImMessage outgoing() {
        ImMessage message = new ImMessage();
        message.setSender("claimed-sender");
        message.setGroupId("claimed-group");
        message.setReceiver("claimed-receiver");
        message.setContent("A message");
        message.setExtraParams(CLIENT_PARAMS);
        return message;
    }
}
