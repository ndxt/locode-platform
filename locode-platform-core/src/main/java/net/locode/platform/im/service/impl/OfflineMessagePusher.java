package net.locode.platform.im.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.aliyun.auth.credentials.Credential;
import com.aliyun.auth.credentials.provider.StaticCredentialProvider;
import com.aliyun.sdk.service.push20160801.AsyncClient;
import com.aliyun.sdk.service.push20160801.models.PushTask;
import com.aliyun.sdk.service.push20160801.models.PushV2Request;
import com.aliyun.sdk.service.push20160801.models.PushV2Response;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.security.SecurityOptUtils;
import darabonba.core.client.ClientOverrideConfiguration;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.common.I18nSupport;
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

import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Semaphore;

@Service
public class OfflineMessagePusher implements MessageSender {

    private static final DateTimeFormatter UTC_FORMAT =
        DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss'Z'").withZone(ZoneOffset.UTC);

    // 限制并发数，确保系统稳定运行
    private static final Semaphore semaphore = new Semaphore(50);

    private StaticCredentialProvider credentialProvider = null;

    @Autowired
    private ApplicationProperties applicationProperties;

    @Autowired
    private MsgPushDeviceDao msgPushDeviceDao;

    private boolean isPushSuccessful(PushV2Response pushResponse) {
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
     * @see <a href="https://api.aliyun.com/api-tools/sdk/Push?version=2016-08-01&language=java-async-tea&tab=primer-doc">aliyun文档</a>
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
        if(userDevices == null || userDevices.isEmpty()) {
            result.setMessage("用户没有对应的设备！");
            return result;
        }
        boolean success = false;
        try (AsyncClient client = this.createClient()){
            // 获取信号量，限制并发
            semaphore.acquire();
            for(MsgPushDevice device : userDevices) {
                // 执行推送 - 注意：虽然推荐使用pushV2，但PushV2Request的API与PushRequest差异较大，
                // 需要额外的适配工作，暂时保持使用原有的push方法
                PushV2Response pushResponse = client.pushV2(buildPushV2Request(sender, receiver, device, message)).get();
                if(isPushSuccessful(pushResponse)){
                    success = true;
                }
            }
            if(!success){
                result.setCode(500);
                result.setMessage("消息推送失败");
            }

        } catch (ExecutionException | InterruptedException e) {
            throw new ObjectException(I18nSupport.getMessage("error.500.push_message_failed", e.getMessage()));
        } finally {
            // 释放信号量
            semaphore.release();
        }
        return result;
    }


    /**
     * 构建推送请求对象 (V2版本)
     * @param sender 发送人
     * @param receiver 接收人
     * @param message 消息
     * @return PushV2Request对象
     */
    private PushV2Request buildPushV2Request(String sender, String receiver, MsgPushDevice device, NoticeMessage message) {
        // 构建额外参数
        JSONObject extraParams = ImMessage.buildExtraParams(message.getExtraParams());
        extraParams.put("sender", sender);
        extraParams.put("receiver", receiver);
        extraParams.put("topUnit", message.getTopUnit());
        extraParams.put("moduleId", message.getModuleId());
        extraParams.put("optMethod", message.getOptMethod());
        extraParams.put("applicationId", message.getApplicationId());
        extraParams.put("optTag", message.getOptTag());

        // 设置过期时间 (8小时)
        Date expireTime = new Date(System.currentTimeMillis() + 8 * 60 * 60 * 1000L);

        PushTask.Builder taskBuilder = PushTask.builder()
                .message(PushTask.Message.builder()
                    .title(message.getMsgSubject()).body(message.getMsgContent()).build())
                .target(PushTask.Target.builder()
                        .type("DEVICE")
                        .value(device.getDeviceId())
                        .build())
                .options(PushTask.Options.builder().expireTime(UTC_FORMAT.format(expireTime.toInstant()))
                        .useChannels("HUAWEI,XIAOMI,VIVO,OPPO,HONOR,MEIZU")
                        .build())
                .notification(PushTask.Notification.builder()
                        .title(message.getMsgSubject())
                        .body(message.getMsgContent())
                        .android(PushTask.Android.builder()
                                .extParameters(extraParams.toJSONString())
                                .badgeActivity(applicationProperties.getMsgPushConfig().getAndroidActivity())
                                //.channelId(applicationProperties.getMsgPushConfig().getAndroidChannel())
                                .options(PushTask.AndroidOptions.builder()
                                        .xiaomi(PushTask.Xiaomi.builder()
                                                .channel(applicationProperties.getMsgPushConfig().getXiaomiChannel())
                                                .build())
                                        .huawei(PushTask.Huawei.builder()
                                                .category("WORK")
                                                .build())
                                        .honor(PushTask.Honor.builder()
                                                .importance(3)
                                                .build())
                                        .vivo(PushTask.Vivo.builder()
                                                .category("TODO")
                                                .build())
                                        .oppo(PushTask.Oppo.builder()
                                                .category("TODO")
                                                .notifyLevel(2L)
                                                .privateMsgTemplateId(applicationProperties.getMsgPushConfig().getOppoMsgTemplate())
                                                .privateTitleParameters(
                                                        JSON.toJSONString(Collections.singletonMap("title", message.getMsgSubject())))
                                                .privateContentParameters(
                                                        JSON.toJSONString(Collections.singletonMap("content", message.getMsgContent())))
                                                .build())
                                        .meizu(PushTask.Meizu.builder()
                                                .noticeMsgType(1)
                                                .build())
                                        .build())
                                .build())
                        .build());
        // 构建完整的PushV2Request
        return PushV2Request.builder()
                .appKey(applicationProperties.getMsgPushConfig().getAppId())
                .pushTask(taskBuilder.build())
                .build();
    }

    /**
     * 创建阿里云推送客户端-centitGaoc123
     * @return Client
     */
    private AsyncClient createClient(){
        if(credentialProvider==null) {
            // Configure Credentials authentication information, including ak, secret, token
            credentialProvider = StaticCredentialProvider.create(Credential.builder()
                    .accessKeyId(SecurityOptUtils.decodeSecurityString(
                            applicationProperties.getMsgPushConfig().getAccessKey()))
                    .accessKeySecret(SecurityOptUtils.decodeSecurityString(
                            applicationProperties.getMsgPushConfig().getAccessSecret()))
                    //.securityToken("<your-token>") // use STS token
                    .build());
        }
        // Configure the Client
        return AsyncClient.builder()
                .region(applicationProperties.getMsgPushConfig().getRegion()) // Region ID
                //.httpClient(httpClient) // Use the configured HttpClient, otherwise use the default HttpClient (Apache HttpClient)
                .credentialsProvider(credentialProvider)
                //.serviceConfiguration(Configuration.create()) // Service-level configuration
                // Client-level configuration rewrite, can set Endpoint, Http request parameters, etc.
                .overrideConfiguration(
                        ClientOverrideConfiguration.create()
                                .setEndpointOverride(applicationProperties.getMsgPushConfig().getEndpoint())//"dysmsapi.aliyuncs.com"
                        //.setConnectTimeout(Duration.ofSeconds(30))
                )
                .build();
    }
}
