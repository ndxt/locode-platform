package net.locode.platform.dde.engine.bizopt.workflow;


import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.common.ResponseData;
import org.springframework.stereotype.Service;

@Service("viewFlowOperation")
public class ViewFlowOperation implements BizOperation {

    /**
     * 流程预览：获取流程状态图、获取流程时序图； 旧版本还有统计信息，如果需要应该单独建一个组件
     * flowInstId: "流程实例ID（必填）",
     * viewType: "查看类型（必填）：
     *         nodeList 返回所有已办节点和在办节点，供前端展示时序图,
     *         flowGraph 返回所有已办节点和在办节点和流程图json供前端展示流程状态图 "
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
