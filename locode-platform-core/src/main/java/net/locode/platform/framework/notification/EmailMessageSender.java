package net.locode.platform.framework.notification;

import com.centit.support.security.SecurityOptUtils;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.mail.EmailException;
import org.apache.commons.mail.MultiPartEmail;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Created by codefan on 17-4-6.
 */
public class EmailMessageSender implements MessageSender {
    private static final Logger logger = LoggerFactory.getLogger(EmailMessageSender.class);

    private final String  emailServerHost;
    private final int  emailServerPort;
    private final String  emailServerUser;
    private final String  emailServerPwd;


    public EmailMessageSender(String serverHost, int serverPort, String serverUser, String serverPwd){
        this.emailServerHost = serverHost;
        this.emailServerPort = serverPort;
        this.emailServerUser = SecurityOptUtils.decodeSecurityString(serverUser);
        this.emailServerPwd = SecurityOptUtils.decodeSecurityString(serverPwd);
    }

    public String getReceiverEmail(String topUnit, String receiver){
        if(receiver.indexOf('@')>0){
            return receiver;
        }
        UserInfo userinfo = CodeRepositoryUtil.getUserInfoByCode(topUnit, receiver);
        if(userinfo==null)
            return null;
        return userinfo.getEmailId();
    }
    /**
     * 发送内部系统消息
     *
     * @param sender   发送人内部用户编码
     * @param receiver 接收人内部用户编码
     * @param message  消息主体
     * @return "OK" 表示成功，其他的为错误信息
     */
    @Override
    public ResponseData sendMessage(String sender, String receiver, NoticeMessage message) {
        String currentTopUnit = message.getTopUnit();
        String receiverEmail = getReceiverEmail(currentTopUnit, receiver);
        String sendEmail = getReceiverEmail(currentTopUnit, sender);
        if(StringUtils.isBlank(sendEmail)){
            sendEmail = emailServerUser;
        }

        if (StringUtils.isBlank(receiverEmail)){
            return ResponseData.makeErrorMessage(2, "该用户没有设置注册邮箱");
        }
        try {
            sendEmail(emailServerHost, emailServerPort, emailServerUser, emailServerPwd,
                    receiverEmail, sendEmail,
                message.getMsgSubject(), message.getMsgContent());
            return ResponseData.successResponse;
        } catch (EmailException e) {
            //e.printStackTrace();
            logger.error(e.getMessage(), e);
            return ResponseData.makeErrorMessage(2, e.getMessage());
        }
    }

    public static void sendEmail(String serverHost, int serverPort, String serverUser, String serverPwd,
            String mailTo, String mailFrom,
                          String msgSubject, String msgContent)
        throws EmailException {
        MultiPartEmail multiMail = new MultiPartEmail();
        // SMTP
        multiMail.setHostName(serverHost);
        multiMail.setSmtpPort(serverPort);
        // 需要提供公用的邮件用户名和密码
        multiMail.setAuthentication(serverUser, serverPwd);
        //multMail.setFrom(CodeRepositoryUtil.getRight("SysMail", "admin_email"));
        multiMail.setFrom(mailFrom);
        multiMail.addTo(mailTo);
        multiMail.setCharset("utf-8");
        multiMail.setSubject(msgSubject);
        msgContent = msgContent.trim();
        if(msgContent.endsWith("</html>") || msgContent.endsWith("</HTML>")){
            multiMail.addPart(msgContent, "text/html;charset=utf-8");
        }else{
            multiMail.setContent(msgContent, "text/plain;charset=gb2312");
        }
        /*if(annexs!=null) {
            for (File attachment : annexs) {
                multMail.attach(attachment);
            }
        }*/
        multiMail.send();
    }
}

