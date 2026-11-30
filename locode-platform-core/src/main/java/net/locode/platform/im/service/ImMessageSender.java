package net.locode.platform.im.service;

import net.locode.platform.im.po.ImGroup;
import net.locode.platform.im.po.ImMessage;

import java.util.List;

public interface ImMessageSender {
    ImGroup createGroup(ImGroup group, List<String> initialUserCodes);
    void sendChatMessage(ImMessage message);
    void sendGroupMessage(ImMessage message);
    void handleReadMessage(ImMessage message);
}
