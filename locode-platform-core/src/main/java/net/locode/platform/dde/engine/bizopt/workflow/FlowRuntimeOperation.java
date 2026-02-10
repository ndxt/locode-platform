package net.locode.platform.dde.engine.bizopt.workflow;


import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.workflow.service.FlowInstManager;
import net.locode.platform.workflow.service.FlowTaskManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

@Service("flowRuntimeOperation")
public class FlowRuntimeOperation implements BizOperation {
    @Autowired
    private FlowTaskManager flowTaskManager;

    @Autowired
    private FlowInstManager flowInstManager;

    @Autowired
    private MessageSource messageSource;



    /**
     * 流程运行时管理：流程变量管理、流程角色管理、流程机构管理
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 待办列表
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        return null;
    }
}
