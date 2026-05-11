package net.locode.platform.dde.engine.bizopt.system;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.utils.OptNodeParamUtil;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.service.OrganizeManager;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;


/**
 * type: userUnitM
     * 用户机构维护组件
 *    完成用户机构关系的增删改功能
 * @author codefan@sina.com
 */
@Service("userUnitManagerOperation")
public class UserUnitManagerOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(UserUnitManagerOperation.class);

    @Autowired
    private OrganizeManager organizeManager;

    @Autowired
    private MessageSource messageSource;

    /**
     * 用户机构维护操作
     * optType: "操作类型：create(创建用户机构关系) | update(更新用户机构关系) | delete(删除用户机构关系)",
     * userUnit:{
     *     "__type__": "variable",
     *     "value": "数据集名.变量名"
     * }
     *--------------------------------------------------------------------------------------------------------------
     * 创建用户机构关系时必须包含：
     * - userUnit: 用户机构关系信息（userCode, unitCode, userStation, userRank等）
     * - topUnit 从上下文自动获取
     * 更新用户机构关系时必须包含：
     * - userUnit.userUnitId: 用户机构关系ID
     * - userUnit中其他要更新的字段
     * 删除用户机构关系时必须包含：
     * - userUnit.userUnitId: 用户机构关系ID
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 操作成功的数量
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String optType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "optType", "unknown");
        JSONObject userUnitJson = OptNodeParamUtil.getJsonObjectParam(bizOptNode, varTrans, "userUnit");
        if(userUnitJson == null){
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank", new Object[]{"userUnit"}, dataOptContext.getLocale()));
        }
        String topUnit = dataOptContext.fetchTopUnit();

        return switch (optType) {
            case "create" -> {
                UserUnit userUnit = JSON.to(UserUnit.class, userUnitJson);
                if(StringUtils.isBlank(userUnit.getUserCode())){
                    throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new Object[]{"userCode"}, dataOptContext.getLocale()));
                }
                if(StringUtils.isBlank(userUnit.getUnitCode())){
                    throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new Object[]{"unitCode"}, dataOptContext.getLocale()));
                }
                userUnit.setTopUnit(topUnit);
                userUnit.setLastUpdator(dataOptContext.getCurrentUserCode());
                organizeManager.saveUserUnit(userUnit);
                bizModel.putDataSet(bizOptNode.getId(), JSON.toJSON(userUnit));
                yield BizOptUtil.createResponseSuccessData(1);
            }
            case "update" -> {
                UserUnit userUnit = JSON.to(UserUnit.class, userUnitJson);
                if(StringUtils.isBlank(userUnit.getUserUnitId())){
                    throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new Object[]{"userUnitId"}, dataOptContext.getLocale()));
                }
                organizeManager.updateUserUnit(userUnit);
                bizModel.putDataSet(bizOptNode.getId(), JSON.toJSON(userUnit));
                yield BizOptUtil.createResponseSuccessData(1);
            }
            case "delete" -> {
                String userUnitId = userUnitJson.getString("userUnitId");
                if(StringUtils.isBlank(userUnitId)){
                    throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new Object[]{"userUnitId"}, dataOptContext.getLocale()));
                }
                organizeManager.deleteUserUnit(userUnitId);
                bizModel.putDataSet(bizOptNode.getId(), userUnitJson);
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
