package net.locode.platform.im.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.aliyun.push20160801.Client;
import com.aliyun.push20160801.models.PushRequest;
import com.aliyun.push20160801.models.PushResponse;
import com.aliyun.tea.TeaException;
import com.aliyun.teautil.models.RuntimeOptions;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.ResponseMapData;
import net.locode.platform.framework.notification.MessageSender;
import net.locode.platform.framework.notification.NoticeMessage;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.HashMap;
import java.util.Map;
import java.util.TimeZone;
import java.util.concurrent.Semaphore;

@Service
public class OfflineMessagePusher implements MessageSender {

    private static final SimpleDateFormat UTC_FORMAT = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'");

    static {
        UTC_FORMAT.setTimeZone(TimeZone.getTimeZone("UTC"));
    }

    // 限制并发数，确保系统稳定运行
    private static final Semaphore semaphore = new Semaphore(50);

    private com.aliyun.teaopenapi.models.Config pushConfig = null;

    @Autowired
    private ApplicationProperties applicationProperties;
    /**
     * 批量推送接口
     * 支持每分钟1000次并发请求
     * @param message JSONArray格式的推送请求参数
     * @return 推送结果
     */
    @Override
    public ResponseData sendMessage(String sender, String receiver, NoticeMessage message) {
        ResponseMapData result = new ResponseMapData();
        try {
            // 获取阿里云推送客户端
            Client client = this.createClient();
            // 获取信号量，限制并发
            semaphore.acquire();
            // 构建推送请求
            PushRequest pushRequest = buildPushRequest(sender, receiver, message);
            // 执行推送
            PushResponse pushResponse = client.pushWithOptions(pushRequest, new RuntimeOptions());
        } catch (Exception e) {
            result.setCode(500);
            result.setMessage(e.getMessage());
            if (e instanceof TeaException teaException) {
                result.addResponseData("recommend", teaException.getData().get("Recommend"));
            }
        } finally {
            // 释放信号量
            semaphore.release();
        }
        return result;
    }

    /**
     * 构建推送请求对象
     * @param sender 发送人
     * @param receiver 接收人
     * @param message 消息
     * @return PushRequest对象
     */
    private PushRequest buildPushRequest(String sender, String receiver, NoticeMessage message) {
        PushRequest pushRequest = new PushRequest();
        Map<String, String> title = new HashMap<>();
        title.put("title", message.getMsgSubject());
        Map<String, String> body = new HashMap<>();
        body.put("content", message.getMsgContent());
        // 设置基本参数
        pushRequest.setTitle(message.getMsgSubject());
        pushRequest.setBody(message.getMsgContent());
        pushRequest.setTargetValue("TargetValue， 这个可能需要在数据库中存储用户和设备的对应关系");
        Date expireTime = new Date(System.currentTimeMillis() + 8 * 60 * 60 * 1000L);
        pushRequest.setExpireTime(UTC_FORMAT.format(expireTime));

        JSONObject extraParams = JSONObject.parseObject(message.getExtraParams());
        extraParams.put("sender", sender);
        extraParams.put("receiver", receiver);
        // 设置安卓相关参数
        pushRequest.setAndroidExtParameters(extraParams.toJSONString());
        pushRequest.setAndroidPopupTitle(message.getMsgSubject());
        pushRequest.setAndroidPopupBody(message.getMsgContent());

        // 设置默认参数（根据Sample.java中的配置）
        pushRequest.setAndroidRenderStyle(0);
        pushRequest.setAppKey(applicationProperties.getMsgPushConfig().getAppId());
        pushRequest.setPushType("NOTICE");
        pushRequest.setDeviceType("ANDROID");
        pushRequest.setTarget("DEVICE");
        pushRequest.setStoreOffline(true);
        pushRequest.setAndroidOpenType("APPLICATION");
        pushRequest.setAndroidNotifyType("VIBRATE");
        pushRequest.setAndroidHuaweiTargetUserType(0);
        pushRequest.setAndroidHonorTargetUserType(0);
        pushRequest.setAndroidVivoPushMode(1);
        pushRequest.setAndroidMessageHuaweiCategory("WORK");
        pushRequest.setAndroidNotificationHonorChannel("NORMAL");
        pushRequest.setAndroidMessageVivoCategory("TODO");
        pushRequest.setAndroidMeizuNoticeMsgType(1);
        pushRequest.setAndroidNotificationXiaomiChannel("142653");
        pushRequest.setAndroidActivity("com.centit.water.ui.activity.PopupPushActivity");
        pushRequest.setAndroidPopupActivity("com.centit.water.ui.activity.PopupPushActivity");
        pushRequest.setAndroidMessageOppoCategory("TODO");
        pushRequest.setAndroidMessageOppoNotifyLevel(2);
        pushRequest.setAndroidOppoPrivateMsgTemplateId("691a70d06eded50139342aa7");
        pushRequest.setAndroidOppoPrivateTitleParameters(title);
        pushRequest.setAndroidOppoPrivateContentParameters(body);
        return pushRequest;
    }

    /**
     * 创建阿里云推送客户端-centitGaoc123
     *
     * @return Client
     * @throws Exception
     */
    private Client createClient() throws Exception {
        if(pushConfig == null) {
            // 工程代码建议使用更安全的无AK方式，凭据配置方式请参见：https://help.aliyun.com/document_detail/378657.html。
            com.aliyun.credentials.models.Config credentialConfig = new com.aliyun.credentials.models.Config();
            credentialConfig.setType("access_key");
            credentialConfig.setAccessKeyId(applicationProperties.getMsgPushConfig().getAccessKey());
            credentialConfig.setAccessKeySecret(applicationProperties.getMsgPushConfig().getAccessSecret());
            com.aliyun.credentials.Client credentialClient = new com.aliyun.credentials.Client(credentialConfig);
            pushConfig = new com.aliyun.teaopenapi.models.Config()
                    .setCredential(credentialClient);
            // Endpoint 请参考 https://api.aliyun.com/product/Push
            pushConfig.endpoint = applicationProperties.getMsgPushConfig().getEndpoint();
        }
        return new Client(pushConfig);
    }
}


