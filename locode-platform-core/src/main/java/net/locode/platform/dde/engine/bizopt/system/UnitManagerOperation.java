package net.locode.platform.dde.engine.bizopt.system;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.service.OrganizeManager;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;


/**
 * type: unitManager
     * 机构维护组件
 *    完成机构的增删改功能
 * @author codefan@sina.com
 */
@Service("unitManagerOperation")
public class UnitManagerOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(UnitManagerOperation.class);

    @Autowired
    private OrganizeManager organizeManager;

    @Autowired
    private MessageSource messageSource;

    /**
     * 机构维护操作
     * optType: "操作类型：create(创建机构) | update(更新机构) | delete(删除机构)",
     * unitInfo:{
     *     "__type__": "variable",
     *     "value": "数据集名.变量名"
     * }
     *--------------------------------------------------------------------------------------------------------------
     * 创建机构时必须包含：
     * - unitInfo: 机构基本信息（unitName, parentUnit, unitType等）
     * - topUnit 从上下文自动获取
     * 更新机构时必须包含：
     * - unitInfo.unitCode: 机构代码
     * - unitInfo中其他要更新的字段
     * - 明确提供 parentUnit 时同步维护当前机构及后代路径；显式 null 表示调整为顶层
     * 删除机构时必须包含：
     * - unitInfo.unitCode: 机构代码
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 操作成功的机构数量
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String optType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "optType", "unknown");
        JSONObject unitInfoJson = OptNodeParamUtil.getJsonObjectParam(bizOptNode, varTrans, "unitInfo");
        if(unitInfoJson == null){
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank", new Object[]{"unitInfo"}, dataOptContext.getLocale()));
        }
        String topUnit = dataOptContext.fetchTopUnit();
        return switch (optType) {
            case "create" -> {
                UnitInfo unitInfo = JSON.to(UnitInfo.class, unitInfoJson);
                if(StringUtils.isBlank(unitInfo.getUnitName())){
                    throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new Object[]{"unitName"}, dataOptContext.getLocale()));
                }
                unitInfo.setTopUnit(topUnit);
                organizeManager.saveUnit(unitInfo);
                bizModel.putDataSet(bizOptNode.getId(), JSON.toJSON(unitInfo));
                //logger.debug("Unit created successfully: {}", unitInfo.getUnitCode());
                yield BizOptUtil.createResponseSuccessData(1);
            }
            case "update" -> {
                UnitInfo unitInfo = JSON.to(UnitInfo.class, unitInfoJson);
                if(StringUtils.isBlank(unitInfo.getUnitCode())){
                    throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new Object[]{"unitCode"}, dataOptContext.getLocale()));
                }
                organizeManager.updateUnit(unitInfo, unitInfoJson.containsKey("parentUnit"));
                bizModel.putDataSet(bizOptNode.getId(), JSON.toJSON(unitInfo));
                //logger.debug("Unit updated successfully: {}", unitInfo.getUnitCode());
                yield BizOptUtil.createResponseSuccessData(1);
            }
            case "delete" -> {
                String unitCode = unitInfoJson.getString("unitCode");
                if(StringUtils.isBlank(unitCode)){
                    throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new Object[]{"unitCode"}, dataOptContext.getLocale()));
                }
                organizeManager.deleteUnit(unitCode);
                bizModel.putDataSet(bizOptNode.getId(), unitInfoJson);
                //logger.debug("Unit deleted successfully: {}", unitCode);
                yield BizOptUtil.createResponseSuccessData(1);
            }
            default -> {
                logger.error("Unknown operation type: {}", optType);
                yield ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        messageSource.getMessage("error.703.invalid_operation_type", new Object[]{optType}, dataOptContext.getLocale()));
            }
        };
    }
}
