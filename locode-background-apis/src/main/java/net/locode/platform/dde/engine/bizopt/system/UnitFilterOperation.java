package net.locode.platform.dde.engine.bizopt.system;

import com.alibaba.fastjson2.JSON;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.compiler.Pretreatment;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.userunitengine.ObjectUserUnitTranslate;
import net.locode.platform.framework.userunitengine.SysUnitFilterEngine;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.service.OrganizeManager;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.text.StringEscapeUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 机构过滤操作
 * 根据机构表达式过滤机构列表
 *
 * @author zhf
 */
@Service("unitFilterOperation")
public class UnitFilterOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(UnitFilterOperation.class);

    @Autowired
    private OrganizeManager organizeManager;

    /**
     * 机构过滤操作
     * filterType: "查询方式：express | properties ,表达式、关键字、属性过滤"
     * unitFilter: "机构过滤表达式，支持模板变量 queryType = express",
     * propertyFilter: {//"机构属性过滤，支持模板变量 queryType = properties",
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  key: "属性名 支持 _lk ，_in 等后缀，默认 _eq"，
     *        value: "过滤条件",
     *      }
     *    ]
     * }，
     * includeSubUnits: "true | false 是否包含子机构",
     * includeUsers : "true | false 是否包含用户列表",
     * asTree: "true | false 是否返回树形结构"
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 过滤后的机构列表、树 或者 单个机构
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);

        String topUnit = StringUtils.isBlank(dataOptContext.fetchTopUnit()) ?
                bizModel.fetchTopUnit() : dataOptContext.fetchTopUnit();

        if (StringUtils.isBlank(topUnit)) {
            logger.error("Top unit is required for unit filter operation");
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    dataOptContext.getI18nMessage("error.701.field_is_blank", "topUnit"));
        }

        String unitFilterTemplate = bizOptNode.getStringParam(varTrans, "unitFilter", null);
        if (StringUtils.isBlank(unitFilterTemplate)) {
            logger.error("Unit filter expression is required");
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    dataOptContext.getI18nMessage("error.701.field_is_blank", "unitFilter"));
        }

        try {
            String unitFilter = Pretreatment.mapTemplateStringAsFormula(unitFilterTemplate, varTrans);

            Set<String> units;
            Object userObj = bizModel.getStackData(ConstantValue.SESSION_DATA_TAG);

            if (userObj instanceof Map<? ,?> userMap) {
               //Map<String, Object> userMap = (Map<String, Object>) userObj;
                String currentUnitCode = (String) userMap.get("currentUnitCode");

                units = SysUnitFilterEngine.calcSystemUnitsByExp(
                        StringEscapeUtils.unescapeHtml4(unitFilter),
                        topUnit, (Map<String, Set<String>>) userMap,
                        new ObjectUserUnitTranslate(UserFilterOperation.makeCalcParam((Map<String, Object>) userMap))
                );
            } else {
                units = SysUnitFilterEngine.calcSystemUnitsByExp(
                        StringEscapeUtils.unescapeHtml4(unitFilter),
                        topUnit,
                        null,
                        new ObjectUserUnitTranslate()
                );
            }

            if (units == null || units.isEmpty()) {
                logger.debug("No units found matching filter: {}", unitFilter);
                bizModel.putDataSet(bizOptNode.getId(), CollectionsOpt.createList());
                return BizOptUtil.createResponseSuccessData(0);
            }

            List<UnitInfo> retUnits = List.of(CodeRepositoryUtil.getUnitInfoByCode(topUnit, units.iterator().next()));

            if (!retUnits.isEmpty()) {
                retUnits.sort(Comparator.comparing(UnitInfo::getUnitOrder));
                CollectionsOpt.sortAsTree(retUnits,
                        (p, c) -> StringUtils.equals(p.getUnitCode(), c.getParentUnit()));
            }

            bizModel.putDataSet(bizOptNode.getId(), JSON.toJSON(retUnits));
            return BizOptUtil.createResponseSuccessData(retUnits.size());

        } catch (Exception e) {
            logger.error("Failed to filter units with expression: {}", unitFilterTemplate, e);
            return BizOptUtil.createResponseData(0, 1,
                    ResponseData.ERROR_PROCESS_FAILED,
                    dataOptContext.getI18nMessage("error.unit_filter_failed", e.getMessage()));
        }
    }
}
