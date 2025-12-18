package net.locode.platform.dde.engine.bizopt.system;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.notification.NoticeMessage;
import net.locode.platform.framework.notification.NotificationCenter;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

/**
 * 消息与通知组件
 * 支持发送邮件和内部消息
 * @author codefan@sina.com
 */
@Service("notificationOperation")
public class NotificationOperation implements BizOperation { //notify

    private static final Logger logger = LoggerFactory.getLogger(NotificationOperation.class);

    private static final String SEND_TYPE_MAIL = "M";
    private static final String SEND_TYPE_INNER = "I";

    @Autowired
    private NotificationCenter notificationCenter;

    /**
     * 消息发送操作
     * sendType: "发送类型：M(邮件) | I(内部消息)，默认I",
     * receivers: "接收用户代码列表，多个用逗号分隔或数组形式",
     * subject: "消息主题",
     * content: "消息内容",
     * msgType: "消息类别，默认msg"
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 发送成功的消息数量
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);

        String sendType = bizOptNode.getStringParam(varTrans, "sendType", SEND_TYPE_INNER);

        Set<String> receivers = parseReceivers(bizOptNode, varTrans);
        if(receivers == null || receivers.isEmpty()){
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    dataOptContext.getI18nMessage("error.701.field_is_blank", "receivers"));
        }

        String subject = bizOptNode.getStringParam(varTrans, "subject", null);
        if(StringUtils.isBlank(subject)){
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    dataOptContext.getI18nMessage("error.701.field_is_blank", "subject"));
        }

        String content = bizOptNode.getStringParam(varTrans, "content", null);
        if(StringUtils.isBlank(content)){
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    dataOptContext.getI18nMessage("error.701.field_is_blank", "content"));
        }

        String msgType = bizOptNode.getStringParam(varTrans, "msgType", "msg");

        String topUnit = dataOptContext.fetchTopUnit();
        String sender = dataOptContext.getCurrentUserCode();

        NoticeMessage message = NoticeMessage.create()
                .typeOf(msgType)
                .subject(subject)
                .content(content)
                .topUnit(topUnit)
                .module(dataOptContext.getOptApiInfo().getModuleId())
                .application(dataOptContext.getOptApiInfo().getApplicationId())
                .method(dataOptContext.getOptApiInfo().getOptApiId());

        ResponseData responseData;
        if (SEND_TYPE_MAIL.equals(sendType)) {
            responseData = notificationCenter.sendMessageAppointedType("M", sender,
                    String.join(",", receivers), message);
        } else if (SEND_TYPE_INNER.equals(sendType)) {
            responseData = notificationCenter.sendMessage(sender, receivers, message);
        } else {
            logger.error("Unknown send type: {}", sendType);
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    dataOptContext.getI18nMessage("error.703.invalid_send_type", sendType));
        }

        bizModel.putDataSet(bizOptNode.getId(), responseData);

        if(responseData.getCode() == 0){
            return BizOptUtil.createResponseSuccessData(receivers.size());
        } else {
            return responseData;
        }
    }

    private Set<String> parseReceivers(OptNode bizOptNode, BizModelJSONTransform varTrans) {
        Object receiversObj = bizOptNode.getParam(varTrans, "receivers");
        if(receiversObj == null){
            return null;
        }

        Set<String> receivers = new HashSet<>();
        if(receiversObj instanceof String receiversStr){
            if(receiversStr.contains(",")){
                receivers.addAll(Arrays.asList(receiversStr.split(",")));
            } else {
                receivers.add(receiversStr);
            }
        } else if(receiversObj instanceof JSONObject jsonObj){
            if(jsonObj.containsKey("value")){
                String receiversStr = jsonObj.getString("value");
                if(receiversStr.contains(",")){
                    receivers.addAll(Arrays.asList(receiversStr.split(",")));
                } else {
                    receivers.add(receiversStr);
                }
            }
        }

        receivers.removeIf(StringUtils::isBlank);
        return receivers;
    }
}
