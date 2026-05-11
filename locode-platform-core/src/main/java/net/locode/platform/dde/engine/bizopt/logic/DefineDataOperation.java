package net.locode.platform.dde.engine.bizopt.logic;

import com.alibaba.fastjson2.JSON;
import com.centit.support.json.JSONTransformer;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.utils.OptNodeParamUtil;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

@Service("defineDataOperation")
public class DefineDataOperation  implements BizOperation {

    @Autowired
    private MessageSource messageSource;

    /**
     * type: defineData
     * 创建数据集
     * jsonValue: "json String 作为数据转换的模版"
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 创建的数据集
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        Object jsonValue = OptNodeParamUtil.getParam(bizOptNode, varTrans, "jsonValue");
        if(jsonValue == null) {
            return BizOptUtil.createResponseData(0, 1,
                    ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank", new String[]{"SetsName"}, dataOptContext.getLocale()));
        }
        if(jsonValue instanceof String jsonString){
            if (StringUtils.isNotEmpty(jsonString)) {
                Object data =
                        JSONTransformer.transformer(jsonString.startsWith("{") || jsonString.startsWith("[") ?
                                JSON.parse(jsonString) : jsonString, varTrans);
                bizModel.putDataSet(bizOptNode.getId(), data);
            }
        } else {
            Object data =
                    JSONTransformer.transformer(jsonValue, varTrans);
            bizModel.putDataSet(bizOptNode.getId(), data);
        }
        return BizOptUtil.createResponseSuccessData(1);
    }
}
