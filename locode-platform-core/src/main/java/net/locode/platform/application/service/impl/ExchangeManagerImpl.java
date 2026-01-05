package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ApplicationResourcesDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.service.ExchangeManager;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.page.dao.PageDraftDao;
import net.locode.platform.resource.dao.*;
import net.locode.platform.workflow.dao.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

/**
 * @author codefan@sina.com
 * 所有的应用相关的信息交换（导入导出）接口， 导入导出的格式包括：json、xlsx两种。
 * 内容包括：1 应用配置信息、2 模块定义信息、3 数据与服务信息、4 数据库元数据、
 *          5 数据字典信息(json、xlsx)、6 校验规则、7 权限表达式
 *          8 页面定义信息、9 接口定义信息、10 流程配置信息（包括：2 应用和流程数据交换定义信息）
 */
@Service
public class ExchangeManagerImpl implements ExchangeManager {

    @Autowired
    private ApplicationInfoDao applicationInfoDao;
    @Autowired
    private ModuleInfoDao moduleInfoDao;
    @Autowired
    private ResourceInfoDao resourceInfoDao;
    @Autowired
    private ApplicationResourcesDao applicationResourcesDao;
    @Autowired
    private DataCatalogDao dataCatalogDao;
    @Autowired
    private DataDictionaryDao dataDictionaryDao;
    @Autowired
    private TableStructDao tableStructDao;
    @Autowired
    private MetaTableDao metaTableDao;
    @Autowired
    private MetaRelationDao metaRelationDao;
    @Autowired
    private MetaColumnDao metaColumnDao;
    @Autowired
    private DataCheckRuleDao dataCheckRuleDao;
    @Autowired
    private RoleFormulaDao roleFormulaDao;
    @Autowired
    private PageDraftDao pageDraftDao;
    @Autowired
    private OptApiDraftDao optApiDraftDao;
    @Autowired
    private FlowInfoDao flowInfoDao;
    @Autowired
    private FlowRoleDefineDao flowRoleDefineDao;
    @Autowired
    private FlowOrganizeDefineDao flowOrganizeDefineDao;
    @Autowired
    private FlowStageDefineDao flowStageDefineDao;
    @Autowired
    private FlowVariableDefineDao flowVariableDefineDao;

    /**
     * 导出应用信息
     * 1 & 2 应用配置信息、模块定义信息
     * applicationInfo modules
     * @param appId 应用ID
     * @return JSON
     */
    public JSONObject exportApplication(String appId) {
        return null;
    }

}
