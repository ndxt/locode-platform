package net.locode.platform.dde.engine.bizopt.system;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.json.JSONTransformer;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.foundation.service.OptFlowNoInfoManager;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.Date;
import java.util.HashMap;
import java.util.Map;

/**
 * type: serialNumber
     * 序列号生成组件
 * 支持生成和预览业务流水号
 * @author codefan@sina.com
 */
@Service("serialNumberOperation")
public class SerialNumberOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(SerialNumberOperation.class);


    @Autowired
    private OptFlowNoInfoManager optFlowNoInfoManager;

    @Autowired
    private MessageSource messageSource;

    @Autowired
    private MetaDataCache metaDataCache;

    /**
     * 序列号操作
     * codeCode: "序列号代码（必填）",
     * optTye: "序列号类型：new(生成) | view(预览)，默认A",
     * baseDateType: "基准日期类型：Y(年) | M(月) | W(周) | D(日) | N(无周期)，默认Y",
     * lshField: "返回结果中序列号字段名，默认lsh",
     * owner: "序列号拥有者代码，默认空",
     * isBaseDate: "是否使用自定义基准日期，默认false",
     * codeBaseDate: "自定义基准日期，默认当前时间",
     * template: "序列号模板，支持变量替换"
     * databaseId: "可选，流水号与业务数据使用同一个 DDE 数据库资源事务；留空沿用平台默认流水号",
     * serialTable: "资源模式的流水池表名，含 OWNER_CODE/CODE_CODE/CODE_DATE/CUR_NO 等标准列",
     * minValue: "资源模式已使用序号下限，默认0；只提高已有池下限，不重置",
     * maxValue: "资源模式序号上限，默认Long.MAX_VALUE；达到上限拒绝分配"
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 生成的序列号信息
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);

        String codeCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "codeCode", null);
        if (StringUtils.isBlank(codeCode)) {
            return ResponseData.makeErrorMessage(
                ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank", new Object[]{"codeCode"}, dataOptContext.getLocale()));
        }

        String optTye = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "optTye", "new");
        String baseDateType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "baseDateType", "Y");
        String lshField = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "lshField", "lsh");

        String owner = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "owner", "");
        String ownCode = owner + dataOptContext.getOptApiInfo().getApplicationId();

        boolean isBaseDate = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "isBaseDate", false);
        Date codeBaseDate = null;
        if (isBaseDate) {
            codeBaseDate = OptNodeParamUtil.getDateParam(bizOptNode, varTrans, "codeBaseDate",  null);
        }
        if(codeBaseDate == null){
            codeBaseDate = DatetimeOpt.currentUtilDate();
        }

        long lsh = 0L;
        String databaseId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "databaseId", null);
        if (StringUtils.isNotBlank(databaseId)) {
            DataService databaseInfo = metaDataCache.getDataService(databaseId);
            if (databaseInfo == null || !DataService.TYPE_DATABASE.equals(databaseInfo.getServiceType())) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("dde.614.serial_resource_invalid", databaseId));
            }
            String serialTable = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "serialTable", "LOCODE_OPT_NUMBER_POOL");
            long minValue = ResourceSerialNumber.parseBound(
                OptNodeParamUtil.getParam(bizOptNode, varTrans, "minValue"), "minValue", 0);
            long maxValue = ResourceSerialNumber.parseBound(
                OptNodeParamUtil.getParam(bizOptNode, varTrans, "maxValue"), "maxValue", Long.MAX_VALUE);
            Date resourceDate = switch (baseDateType) {
                case "M" -> DatetimeOpt.truncateToMonth(codeBaseDate);
                case "D" -> DatetimeOpt.truncateToDay(codeBaseDate);
                case "Y" -> DatetimeOpt.truncateToYear(codeBaseDate);
                case "W" -> DatetimeOpt.truncateToWeek(codeBaseDate);
                case "N" -> OptFlowNoInfoManager.DefaultCodeDate;
                default -> throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("dde.614.serial_parameter_invalid", "baseDateType"));
            };
            lsh = ResourceSerialNumber.allocate(AbstractSourceConnectThreadHolder.fetchConnect(databaseInfo),
                serialTable, ownCode, codeCode, resourceDate, minValue, maxValue, optTye, dataOptContext);
        } else if ("new".equals(optTye)) {
            lsh = switch (baseDateType) {
                case "M" -> optFlowNoInfoManager.newNextLshBaseMonth(ownCode, codeCode, codeBaseDate);
                case "D" -> optFlowNoInfoManager.newNextLshBaseDay(ownCode, codeCode, codeBaseDate);
                case "Y" -> optFlowNoInfoManager.newNextLshBaseYear(ownCode, codeCode, codeBaseDate);
                case "W" -> optFlowNoInfoManager.newNextLshBaseWeek(ownCode, codeCode, codeBaseDate);
                default -> optFlowNoInfoManager.newNextLsh(ownCode, codeCode);
            };
        } else if ("view".equals(optTye)) {
            lsh = switch (baseDateType) {
                case "M" -> optFlowNoInfoManager.viewNextLshBaseMonth(ownCode, codeCode, codeBaseDate);
                case "D" -> optFlowNoInfoManager.viewNextLshBaseDay(ownCode, codeCode, codeBaseDate);
                case "Y" -> optFlowNoInfoManager.viewNextLshBaseYear(ownCode, codeCode, codeBaseDate);
                case "W" -> optFlowNoInfoManager.viewNextLshBaseWeek(ownCode, codeCode, codeBaseDate);
                default -> optFlowNoInfoManager.viewNextLsh(ownCode, codeCode);
            };
        }

        Map<String, Object> data = new HashMap<>();
        data.put("no", lsh);
        data.put(lshField, lsh);
        data.put("owner", owner);
        data.put("codeCode", codeCode);
        data.put("baseDate", codeBaseDate);

        String template = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "template", null);
        if (StringUtils.isNotBlank(template)) {
            Object calculated = JSONTransformer.transformer(template,  new BizModelJSONTransform(bizModel, data));
            if(calculated !=null){
                data.put(lshField, StringBaseOpt.castObjectToString(calculated));
            }
        }
        bizModel.putDataSet(bizOptNode.getId(), data);
        logger.debug("Serial number generated: codeCode={}, type={}, lsh={}", codeCode, optTye, lsh);
        return BizOptUtil.createResponseSuccessData(1);
    }

}
