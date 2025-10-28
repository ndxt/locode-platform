package net.locode.platform.framework.notification;

import net.locode.platform.framework.common.ResponseData;

/**
 * Created by codefan on 17-7-24.
 */
public class DummyMessageSenderImpl implements MessageSender{
    private DummyMessageSenderImpl(){

    }
    public final static DummyMessageSenderImpl instance = new DummyMessageSenderImpl();

    @Override
    public ResponseData sendMessage(String sender, String receiver, NoticeMessage message) {
        return ResponseData.successResponse;
    }

}
