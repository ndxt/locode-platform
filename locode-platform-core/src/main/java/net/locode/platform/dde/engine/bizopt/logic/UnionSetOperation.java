package net.locode.platform.dde.engine.bizopt.logic;

import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.utils.OptNodeParamUtil;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.DataSetOptUtil;
import net.locode.platform.framework.common.ResponseData;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

public class UnionSetOperation implements BizOperation {

    /**
     * type: union
     * 上下连接，合并两个数据集，类似于append
     * data:{
     *     "__type__": "variable",
     *     "value": "数据集名.变量名"
     * },
     * data2:{
     *     "__type__": "variable",
     *     "value": "数据集名.变量名"
     * },
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 统计结果
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        Object dataSet = OptNodeParamUtil.getParam(bizOptNode, varTrans, "data");
        Object dataSet2 = OptNodeParamUtil.getParam(bizOptNode, varTrans, "data2");
        Object destDs = unionTwoDataSet(dataSet, dataSet2);
        if (destDs != null) {
            bizModel.putDataSet(bizOptNode.getId(), destDs);
            return BizOptUtil.createResponseSuccessData(1);
        }
        return BizOptUtil.createResponseSuccessData(0);
    }

    /**
     * 这个是 连个集合 的 unionALL 操作；如果 需要去掉重复的数据集，用jion来代替
     *
     * @param mainDataSet  主数据集
     * @param slaveDataSet 次数据集
     * @return newDataset
     */
    private static Object unionTwoDataSet(Object mainDataSet, Object slaveDataSet) {
        if (mainDataSet == null) {
            return slaveDataSet;
        }
        if (slaveDataSet == null) {
            return mainDataSet;
        }
        List<Map<String, Object>> mainData = DataSetOptUtil.objectToDataList(mainDataSet);
        List<Map<String, Object>> slaveData = DataSetOptUtil.objectToDataList(slaveDataSet);
        List<Map<String, Object>> resultData = new ArrayList<>(mainData.size() + slaveData.size());
        resultData.addAll(mainData);
        resultData.addAll(slaveData);
        return resultData;
    }
}
