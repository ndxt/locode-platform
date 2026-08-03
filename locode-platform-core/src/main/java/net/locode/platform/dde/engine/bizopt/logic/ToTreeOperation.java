package net.locode.platform.dde.engine.bizopt.logic;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.algorithm.GeneralAlgorithm;
import com.centit.support.common.ObjectException;
import com.centit.support.compiler.VariableFormula;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.DataSetOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;

public class ToTreeOperation implements BizOperation {

    /**
     * type: toTree
     * 按照父子关系组织成树，结果是一个树形结构
     * data:{
     *     "__type__": "variable",
     *     "value": "数据集名.变量名"
     * },
     * parentExpress: "数据记录中 从父记录中获取的值的 表达式 ， 和下面的值相等表示父子关系成立",
     * childExpress : "数据记录中 从子记录中获取的值的 表达式 ， 和上面的值相等表示子父关系成立",
     * childrenFiled ："子记录集的字段名， children， 它是一个树形结构的数组"
     * maxDepth : "可选最大树深度，-1 表示不额外限制",
     * maxNodes : "可选最大节点数，-1 时遵循执行上下文限制",
     * 构建过程中检测环并在超过深度/节点上限时失败；保留原有森林语义和 childrenFiled 输出。
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 树形结构数据
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String parentExpress = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "parentExpress", null);
        String childExpress = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "childExpress", null);
        String childrenFiled = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "childrenFiled",  "children");
        if (StringUtils.isBlank(parentExpress) || StringUtils.isBlank(childExpress)) {
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                    I18nSupport.getMessage("dde.614.parent_child_expr_config_error", dataOptContext.getLocale()));
        }
        Object data = OptNodeParamUtil.getParam(bizOptNode, varTrans, "data");
        if(data!=null) {
            int inputCount = DataSetOptUtil.fetchDataSize(data);
            dataOptContext.recordCurrentInputCount(inputCount);
            dataOptContext.checkInputRows(inputCount);
            int maxDepth = OptNodeParamUtil.getIntParam(bizOptNode, varTrans, "maxDepth", -1);
            int maxNodes = OptNodeParamUtil.getIntParam(bizOptNode, varTrans, "maxNodes", -1);
            if (maxNodes < 0 && dataOptContext.getExecutionLimits() != null
                && dataOptContext.getExecutionLimits().getMaxOutputRows() >= 0) {
                long limit = dataOptContext.getExecutionLimits().getMaxOutputRows();
                maxNodes = limit > Integer.MAX_VALUE ? Integer.MAX_VALUE : (int) limit;
            }
            TreeRelationUtil.TreeResult tree = TreeRelationUtil.build(
                DataSetOptUtil.objectToDataList(data),
                (p, c) -> GeneralAlgorithm.equals(
                    VariableFormula.calculate(parentExpress, p),
                    VariableFormula.calculate(childExpress, c), false),
                childrenFiled, maxDepth, maxNodes);
            JSONArray treeJSON = new JSONArray();
            treeJSON.addAll(tree.roots());
            // 输出限额按总节点数（扁平深度优先序列）校验，避免仅按根节点数放行超大树。
            dataOptContext.checkOutputForPublication(treeJSON, tree.flat().size());
            bizModel.putDataSet(bizOptNode.getId(), treeJSON);
            return BizOptUtil.createResponseSuccessData(tree.roots().size());
        }
        return BizOptUtil.createResponseSuccessData(0);
    }

}
