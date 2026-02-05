package net.locode.platform.dde.engine.bizopt.workflow;


import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.common.ResponseData;
import org.springframework.stereotype.Service;

@Service("flowStatusOperation")
public class FlowStatusOperation implements BizOperation {


    /**
     * 流程状态管理，流程实例状态管理（包括删除流程），和流程节点状态管理,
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
