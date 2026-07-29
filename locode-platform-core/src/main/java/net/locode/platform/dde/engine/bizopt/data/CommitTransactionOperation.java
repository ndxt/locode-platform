package net.locode.platform.dde.engine.bizopt.data;

import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.List;


@Service("commitTransactionOperation")
public class CommitTransactionOperation implements BizOperation {

    @Autowired
    private MetaDataCache metaDataCache;

    /**
     * type: commit
     * 事务操作： 提交操作、回滚操作
     * optType : "commit ｜ rollback",
     * databaseType: "all ｜ list",
     * databaseCodes:{ //可以是多个数据库 代码
     *}，
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String optType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"optType",  "commit");
        String databaseType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "databaseType", "list");

        if("rollback".equalsIgnoreCase(optType)){
            if ("all".equals(databaseType)) {//默认提交当前线程所有事物
                AbstractSourceConnectThreadHolder.rollbackAll();
                return BizOptUtil.createResponseSuccessData(1);
            }
            List<String> databaseCodeArray = OptNodeParamUtil.getStringListParam(bizOptNode, varTrans, "databaseCodes");
            assert databaseCodeArray != null;
            for (String databaseCode : databaseCodeArray) {//回滚选中库的事物
                DataService sourceInfo = metaDataCache.getDataService(databaseCode);
                AbstractSourceConnectThreadHolder.rollback(sourceInfo);
            }
            return BizOptUtil.createResponseSuccessData(databaseCodeArray.size());
        } else {
            if ("all".equals(databaseType)) {//默认提交当前线程所有事物
                AbstractSourceConnectThreadHolder.commitAll();
                return BizOptUtil.createResponseSuccessData(1);
            }
            List<String> databaseCodeArray = OptNodeParamUtil.getStringListParam(bizOptNode, varTrans, "databaseCodes");
            assert databaseCodeArray != null;
            for (String databaseCode : databaseCodeArray) {//回滚选中库的事物
                DataService sourceInfo = metaDataCache.getDataService(databaseCode);
                AbstractSourceConnectThreadHolder.commit(sourceInfo);
            }
            return BizOptUtil.createResponseSuccessData(databaseCodeArray.size());
        }
    }
}
