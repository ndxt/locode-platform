package net.locode.platform.dde.engine.bizopt.system;

import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.utils.OptNodeParamUtil;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.DictionaryMapUtils;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.service.OrganizeManager;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.List;


/**
 * type: userUnitQ
     * 用户机构维护组件
 *    完成用户机构关系的增删改功能
 * @author codefan@sina.com
 */
@Service("userUnitOperation")
public class UserUnitQueryOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(UserUnitQueryOperation.class);

    @Autowired
    private OrganizeManager organizeManager;

    @Autowired
    private MessageSource messageSource;

    /**
     * 用户机构查询 ｜ 机构用户查询 ，只能查询一个用户或者一个机构
     * queryType: "userUnit 查询当前租户下的角色，unitUser 查询当前应用下的角色",
     * userCode: "用户代码， queryType = userUnit"
     * unitCode: "机构代码， queryType = unitUser"
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 用户机构列表
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String queryType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "queryType", "unknown");
        String topUnit = dataOptContext.fetchTopUnit();

        return switch (queryType) {
            case "userUnit" -> {
                String userCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "userCode", null);
                if(StringUtils.isBlank(userCode)){
                    throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new Object[]{"userCode"}, dataOptContext.getLocale()));
                }
                List<UserUnit> userUnits = organizeManager.listUserUnits(topUnit, userCode);
                bizModel.putDataSet(bizOptNode.getId(), DictionaryMapUtils.objectsToJSONArray(topUnit, userUnits));
                yield BizOptUtil.createResponseSuccessData(userUnits.size());
            }
            case "unitUser" -> {
                String unitCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "unitCode", null);
                if(StringUtils.isBlank(unitCode)){
                    throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new Object[]{"unitCode"}, dataOptContext.getLocale()));
                }
                List<UserUnit> userUnits = organizeManager.listUnitUsers(unitCode);
                bizModel.putDataSet(bizOptNode.getId(), DictionaryMapUtils.objectsToJSONArray(topUnit, userUnits));
                yield BizOptUtil.createResponseSuccessData(userUnits.size());
            }
            default -> {
                logger.error("Unknown operation type: {}", queryType);
                yield ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        messageSource.getMessage("error.703.invalid_operation_type", new Object[]{queryType}, dataOptContext.getLocale()));
            }
        };
    }
}
