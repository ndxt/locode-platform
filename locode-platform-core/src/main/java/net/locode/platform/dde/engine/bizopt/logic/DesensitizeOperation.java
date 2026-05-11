package net.locode.platform.dde.engine.bizopt.logic;

import com.centit.support.algorithm.ReflectionOpt;
import com.centit.support.common.LeftRightPair;
import com.centit.support.security.DesensitizeOptUtils;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.utils.OptNodeParamUtil;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.DataSetOptUtil;
import net.locode.platform.framework.common.ResponseData;

import java.util.Collection;
import java.util.Map;

public class DesensitizeOperation implements BizOperation {

    /**
     * type: desensitize
     * 脱敏 对目标数据进行脱敏
     * targetData : {
     *     "__type__": "leftValue",
     *     "value": "变量表达式.通常指向一个数据集"
     * },
     * desensitizeFields : {
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  key: "fieldName"，
     *        value: "rule; 脱密规则",
     *      }
     *    ]
     *}
     * 脱敏操作
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 脱敏后的数据集
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {

        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        LeftRightPair<String, Object> targetData = OptNodeParamUtil.getLeftValue(bizOptNode, varTrans, "targetData");
        LeftRightPair<String, String> targetId =  ReflectionOpt.splitLabel(targetData.getLeft());

        Map<String, String> mapInfo = OptNodeParamUtil.getStringMapParam(bizOptNode, varTrans, "desensitizeFields");
        int count = 0;
        Object data = targetData.getRight();
        if (mapInfo != null && data != null) {
            count = DataSetOptUtil.fetchDataSize(data);
            if(data instanceof Collection<?> arrayData ){
                //noinspection unchecked
                DesensitizeOptUtils.desensitize((Collection<Object>) arrayData, DesensitizeOptUtils.mapDesensitizeOpt(mapInfo));
                BizOptUtil.setTargetData(bizModel, targetId, data);
            } else if(data instanceof Map<?,?> mapData) {
                //noinspection unchecked
                DesensitizeOptUtils.desensitize((Map<String, Object>)mapData, DesensitizeOptUtils.mapDesensitizeOpt(mapInfo));
                BizOptUtil.setTargetData(bizModel, targetId, mapData);
            }
        }
        return BizOptUtil.createResponseSuccessData(count);
    }
}
