package net.locode.platform.dde.engine.bizopt.system;

import com.alibaba.fastjson2.JSON;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.common.TreeNode;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.resource.po.DataDictionary;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.List;

/**
 * type: dictionary
     * 数据字典查询组件
 * 支持获取字典列表和树形结构
 * @author zhf
 * @author codefan@sina.com
 */
@Service("dictionaryOperation")
public class DictionaryOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(DictionaryOperation.class);

    @Autowired
    private MessageSource messageSource;

    /**
     * 数据字典操作
     * catalog: "字典类别代码",
     * asTree: "true | false 是否返回树形结构，默认false",
     * startCode: "树形结构的起始节点代码（仅asTree=true时有效）",
     * levels: "树形结构的层级深度，-1表示不限制（仅asTree=true时有效）"
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 字典数据列表或树形结构
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);

        // 获取字典类别代码
        String catalog = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "catalog", null);
        if(StringUtils.isBlank(catalog)){
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank", new Object[]{"catalog"}, dataOptContext.getLocale()));
        }

        // 获取是否返回树形结构
        boolean asTree = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "asTree", false);
        // 获取字典数据
        List<DataDictionary> dicts = CodeRepositoryUtil.getDictionary(catalog);
        if(dicts == null || dicts.isEmpty()){
            logger.warn("Dictionary not found for catalog: {}", catalog);
            return ResponseData.makeErrorMessage(
                ObjectException.DATA_NOT_FOUND_EXCEPTION,
                messageSource.getMessage("error.604.dictionary_not_found", new Object[]{catalog}, dataOptContext.getLocale()));
        }

        // 根据asTree参数返回不同格式的数据
        if(asTree) {
            List<TreeNode<DataDictionary>> tree = CollectionsOpt.storedAsTree(dicts,
                    (p, c) -> Strings.CS.equals( p.getDataCode(), c.getParentCode()));
            bizModel.putDataSet(bizOptNode.getId(), CollectionsOpt.treeToJSONArray(tree, "children"));
        } else {
            // 返回平铺的列表数据
            bizModel.putDataSet(bizOptNode.getId(), JSON.toJSON(dicts));
        }

        return BizOptUtil.createResponseSuccessData(dicts.size());
    }

}
