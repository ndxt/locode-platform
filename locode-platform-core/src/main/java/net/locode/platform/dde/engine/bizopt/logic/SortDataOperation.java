package net.locode.platform.dde.engine.bizopt.logic;

import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.utils.OptNodeParamUtil;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.DataSetOptUtil;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;

import java.util.List;
import java.util.Map;

public class SortDataOperation implements BizOperation {

    /**
     * type: sort
     * 对数据进行排序
     * data:{
     *     "__type__": "variable",
     *     "value": "数据集名.变量名"
     * },
     * sortBy: [ "fieldName", "fieldName2", "fieldName3" ],
     * nullAsFist: true/false
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 排序的数据
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        List<String> sortBy = OptNodeParamUtil.getStringListParam(bizOptNode, varTrans, "sortBy");
        if (sortBy == null || sortBy.isEmpty()) {
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                    I18nSupport.getMessage("dde.614.sort_field_config_error", dataOptContext.getLocale()));
        }
        boolean nullAsFist = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "nullAsFist", true);
        Object data = OptNodeParamUtil.getParam(bizOptNode, varTrans, "data");
        if(data!=null) {
            List<Map<String, Object>> destDs = DataSetOptUtil.objectToDataList(data);
            DataSetOptUtil.sortByFields(destDs, sortBy,nullAsFist);
            bizModel.putDataSet(bizOptNode.getId(), destDs);
            return BizOptUtil.createResponseSuccessData(1);
        }
        return BizOptUtil.createResponseSuccessData(0);
    }
}
