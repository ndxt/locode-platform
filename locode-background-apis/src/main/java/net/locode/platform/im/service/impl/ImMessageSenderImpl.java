package net.locode.platform.im.service.impl;

import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.notification.MessageSender;
import net.locode.platform.framework.notification.NoticeMessage;
import net.locode.platform.im.service.ImMessageSender;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
public class ImMessageSenderImpl implements ImMessageSender, MessageSender {


    @Override
    public ResponseData sendMessage(String sender, String receiver, NoticeMessage message) {
        return null;
    }
}
