package net.locode.platform.dde.engine.bizopt.system;

import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.IOptApiInfo;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

/**
 * type: logWrite
     * 日志写入组件
 * 将业务操作日志写入日志中心
 * @author codefan@sina.com
 */
@Service("logWriteOperation")
public class LogWriteOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(LogWriteOperation.class);
    
    @Autowired
    private MessageSource messageSource;

    /**
     * 日志写入操作
     * logType: "日志类型：compare(差异比较) | normal(普通日志)，默认normal",
     * logLevel: "日志级别：0(信息) | 1(错误) | 2(警告) | 3(调试) | 4(同机构可见) | 5(仅自己可见)，默认0",
     * optTag: "业务标签，业务对象的关键字，不能为空",
     * optMethod: "操作方法，默认使用当前apiId",
     * optContent: "日志内容描述 不能为空",
     * unitCode : "日志归宿部门"
     * newValue: "新值（更新后的值）",
     * oldValue: "旧值（更新前的值）"
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 写入日志数量
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);

        String logType = bizOptNode.getStringParam(varTrans, "logType", "normal");
        String logLevel = bizOptNode.getStringParam(varTrans, "logLevel", OperationLog.LEVEL_INFO);

        String optTag = bizOptNode.getStringParam(varTrans, "optTag", null);
        String optContent = bizOptNode.getStringParam(varTrans, "optContent", null);
        if(StringUtils.isBlank(optTag) || StringUtils.isBlank(optContent)){
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank", new Object[]{"optTag or optContent"}, dataOptContext.getLocale()));
        }
        IOptApiInfo optApiInfo = dataOptContext.getOptApiInfo();
        String optMethod = bizOptNode.getStringParam(varTrans, "optMethod", optApiInfo.getOptApiId());
        Object newValueObj = bizOptNode.getParam(varTrans, "newValue");
        Object oldValueObj = bizOptNode.getParam(varTrans, "oldValue");
        UserInfo userSession = dataOptContext.getCurrentUser();
        OperationLog optLog = OperationLog.create()
                .application(optApiInfo.getApplicationId())
                .level(logLevel)
                .module(optApiInfo.getModuleId())
                .topUnit(dataOptContext.fetchTopUnit())
                .unit(bizOptNode.getStringParam(varTrans, "unitCode", null))
                .user(userSession.getUserCode())
                .loginIp(dataOptContext.getCurrentLoginInfo().getLoginIp())
                .correlation(dataOptContext.getLogId())
                .tag(optTag)
                .method(optMethod)
                .content(optContent);

        if("compare".equals(logType)){
            optLog.makeDifference(oldValueObj, newValueObj);
        } else {
            if(newValueObj != null){
                optLog.newObject(newValueObj);
            }
            if(oldValueObj != null){
                optLog.oldObject(oldValueObj);
            }
        }
        OperationLogCenter.log(optLog);
        logger.debug("Operation log written: tag={}, method={}, level={}", optTag, optMethod, logLevel);
        return BizOptUtil.createResponseSuccessData(1);
    }
}