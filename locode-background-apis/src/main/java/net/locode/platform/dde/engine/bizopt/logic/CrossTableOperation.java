package net.locode.platform.dde.engine.bizopt.logic;

import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.common.ResponseData;

public class CrossTableOperation implements BizOperation {

    /**
     * data:{
     *     "__type__": "variable",
     *     "value": "数据集名.变量名"
     * },
     * groupBy: [ "fieldName", "fieldName2", "fieldName3" ],
     * calcFields: [
     *   { "targetField": "fieldName",
     *    "statField" : "fieldName 被统计的字段名",
     *    "statType" : "count | countDistinct | min | max | mean | sum | sumSq | prod | sumLog | geometricMean | variance | gather | concat"
     *    }
     * ]
     *}
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 统计结果
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        return null;
    }
}
