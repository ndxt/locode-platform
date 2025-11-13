package net.locode.platform.dde.engine.bizopt.logic;

import com.alibaba.fastjson2.JSON;
import com.centit.support.json.JSONTransformer;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;

public class DefineDataOperation  implements BizOperation {

    /**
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
        String jsonValue = bizOptNode.getStringParam(varTrans, "jsonValue", null);
        if (StringUtils.isNotEmpty(jsonValue)){
            Object data =
                    JSONTransformer.transformer(jsonValue.startsWith("{") || jsonValue.startsWith("[") ?
                            JSON.parse(jsonValue) : jsonValue, varTrans);
            bizModel.putDataSet(bizOptNode.getId(), data);
        }else {
            return BizOptUtil.createResponseData(0, 1,
                    ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    dataOptContext.getI18nMessage("error.701.field_is_blank", "SetsName"));
        }
        return BizOptUtil.createResponseSuccessData(1);
    }
}
