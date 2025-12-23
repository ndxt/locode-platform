package net.locode.platform.im.service;

import net.locode.platform.im.po.ImMessage;

public interface ImMessageSender {
    void sendChatMessage(ImMessage message);
    void sendGroupMessage(ImMessage message);
    void handleReadMessage(ImMessage message);
}
