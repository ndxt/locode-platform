package net.locode.platform.dde.engine.bizopt.system;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.migration.service.MigrationManager;
import org.springframework.stereotype.Service;

/** Dedicated native migration boundary; no tenant, source, SQL, or target table input. */
@Service("basicDataMigrationOperation")
public class BasicDataMigrationOperation implements BizOperation {
    private static final org.slf4j.Logger logger = org.slf4j.LoggerFactory.getLogger(BasicDataMigrationOperation.class);
    private final MigrationManager manager;
    public BasicDataMigrationOperation(MigrationManager manager) { this.manager = manager; }
    @Override
    public ResponseData runOpt(BizModel model, OptNode node, DataOptContext context) {
        context.checkExecutionAllowed();
        BizModelJSONTransform transform = new BizModelJSONTransform(model);
        String action = OptNodeParamUtil.getStringParam(node, transform, "action", "overview");
        JSONObject input = OptNodeParamUtil.getJsonObjectParam(node, transform, "input");
        JSONObject result;
        try {
            result = manager.execute(action, input, context.fetchTopUnit(),
                context.getOptApiInfo() == null ? null : context.getOptApiInfo().getApplicationId(), context.getCurrentUserCode());
        } catch (RuntimeException failure) {
            // Report location without request payload, source connection details or account credentials.
            logger.error("Migration action {} failed: {} at {}", action, failure.getClass().getName(),
                    java.util.Arrays.stream(failure.getStackTrace()).limit(8).toList());
            throw failure;
        }
        model.putDataSet(node.getId(), result);
        return BizOptUtil.createResponseSuccessData(1);
    }
}
