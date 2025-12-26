package net.locode.platform.im.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.aliyun.push20160801.Client;
import com.aliyun.push20160801.models.PushRequest;
import com.aliyun.push20160801.models.PushResponse;
import com.aliyun.tea.TeaException;
import com.aliyun.teautil.models.RuntimeOptions;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.security.SecurityOptUtils;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.ResponseMapData;
import net.locode.platform.framework.notification.MessageSender;
import net.locode.platform.framework.notification.NoticeMessage;
import net.locode.platform.im.dao.MsgPushDeviceDao;
import net.locode.platform.im.po.ImMessage;
import net.locode.platform.im.po.MsgPushDevice;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.text.SimpleDateFormat;
import java.util.*;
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

    @Autowired
    private MsgPushDeviceDao msgPushDeviceDao;

    private boolean isPushSuccessful(PushResponse pushResponse) {
        if (pushResponse == null) {
            return false;
        }
        // 1. 检查HTTP状态码
        if (pushResponse.getStatusCode() == null || pushResponse.getStatusCode() != 200) {
            return false;
        }
        // 2. 检查响应体
        if (pushResponse.getBody() == null) {
            return false;
        }
        // 3. 检查关键字段
        String requestId = pushResponse.getBody().getRequestId();
        String messageId = pushResponse.getBody().getMessageId();
        return StringUtils.isNotBlank(requestId) && StringUtils.isNotBlank(messageId);
    }

    /**
     * 批量推送接口
     * 支持每分钟1000次并发请求
     * @param message JSONArray格式的推送请求参数
     * @return 推送结果
     */
    @Override
    public ResponseData sendMessage(String sender, String receiver, NoticeMessage message) {
        ResponseMapData result = new ResponseMapData();
        if(!applicationProperties.getMsgPushConfig().isEnable()) {
            result.setMessage("推送功能未启用，无法发送离线信息！");
            return result;
        }
        //只发送三日内注册的设备
        List<MsgPushDevice> userDevices =  msgPushDeviceDao.listUserActivityDevice(receiver,
                DatetimeOpt.addDays(DatetimeOpt.currentUtilDate(), -3));
        if(userDevices == null || !userDevices.isEmpty()) {
            result.setMessage("用户没有对应的设备！");
            return result;
        }
        boolean success = false;
        try {
            // 获取阿里云推送客户端
            Client client = this.createClient();
            // 获取信号量，限制并发
            semaphore.acquire();
            for(MsgPushDevice device : userDevices) {
                // 执行推送
                PushResponse pushResponse = client.pushWithOptions(buildPushRequest(sender, receiver, device, message),
                        new RuntimeOptions());
                if(isPushSuccessful(pushResponse)){
                    success = true;
                }
            }
            if(!success){
                result.setCode(500);
                result.setMessage("消息推送失败");
            }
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
    private PushRequest buildPushRequest(String sender, String receiver, MsgPushDevice device, NoticeMessage message) {
        PushRequest pushRequest = new PushRequest();
        Map<String, String> title = new HashMap<>();
        title.put("title", message.getMsgSubject());
        Map<String, String> body = new HashMap<>();
        body.put("content", message.getMsgContent());
        // 设置基本参数
        pushRequest.setTitle(message.getMsgSubject());
        pushRequest.setBody(message.getMsgContent());
        pushRequest.setTargetValue(device.getDeviceId());
        Date expireTime = new Date(System.currentTimeMillis() + 8 * 60 * 60 * 1000L);
        pushRequest.setExpireTime(UTC_FORMAT.format(expireTime));

        JSONObject extraParams = ImMessage.buildExtraParams(message.getExtraParams());
        extraParams.put("sender", sender);
        extraParams.put("receiver", receiver);
        extraParams.put("topUnit", message.getTopUnit());
        extraParams.put("moduleId", message.getModuleId());
        extraParams.put("optMethod", message.getOptMethod());
        extraParams.put("applicationId", message.getApplicationId());
        extraParams.put("optTag", message.getOptTag());

        // 设置安卓相关参数
        pushRequest.setAndroidExtParameters(extraParams.toJSONString());
        pushRequest.setAndroidPopupTitle(message.getMsgSubject());
        pushRequest.setAndroidPopupBody(message.getMsgContent());

        // 设置默认参数（根据Sample.java中的配置）
        pushRequest.setAndroidRenderStyle(0);
        pushRequest.setAppKey(applicationProperties.getMsgPushConfig().getAppId());
        pushRequest.setPushType("NOTICE");
        pushRequest.setDeviceType(device.getDeviceType());//"ANDROID");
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
        pushRequest.setAndroidNotificationXiaomiChannel(applicationProperties.getMsgPushConfig().getXiaomiChannel());
        pushRequest.setAndroidActivity(applicationProperties.getMsgPushConfig().getAndroidActivity());
        pushRequest.setAndroidPopupActivity(applicationProperties.getMsgPushConfig().getAndroidPopupActivity());
        pushRequest.setAndroidMessageOppoCategory("TODO");
        pushRequest.setAndroidMessageOppoNotifyLevel(2);
        pushRequest.setAndroidOppoPrivateMsgTemplateId(applicationProperties.getMsgPushConfig().getOppoMsgTemplate());
        pushRequest.setAndroidOppoPrivateTitleParameters(title);
        pushRequest.setAndroidOppoPrivateContentParameters(body);
        return pushRequest;
    }

    /**
     * 创建阿里云推送客户端-centitGaoc123
     * @return Client
     * @throws Exception
     */
    private Client createClient() throws Exception {
        if(pushConfig == null) {
            // 工程代码建议使用更安全的无AK方式，凭据配置方式请参见：https://help.aliyun.com/document_detail/378657.html。
            com.aliyun.credentials.models.Config credentialConfig = new com.aliyun.credentials.models.Config();
            credentialConfig.setType("access_key");
            credentialConfig.setAccessKeyId(SecurityOptUtils.decodeSecurityString(
                    applicationProperties.getMsgPushConfig().getAccessKey()));
            credentialConfig.setAccessKeySecret(SecurityOptUtils.decodeSecurityString(
                    applicationProperties.getMsgPushConfig().getAccessSecret()));
            com.aliyun.credentials.Client credentialClient = new com.aliyun.credentials.Client(credentialConfig);
            pushConfig = new com.aliyun.teaopenapi.models.Config()
                    .setCredential(credentialClient);
            // Endpoint 请参考 https://api.aliyun.com/product/Push
            pushConfig.endpoint = applicationProperties.getMsgPushConfig().getEndpoint();
        }
        return new Client(pushConfig);
    }
}


