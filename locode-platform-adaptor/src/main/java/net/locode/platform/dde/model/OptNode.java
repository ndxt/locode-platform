package net.locode.platform.dde.model;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.BooleanBaseOpt;
import lombok.Getter;
import lombok.Setter;
import net.locode.platform.dde.utils.ConstantValue;

/**
 * 业务处理节点描述
 *   "id":"VKRRQwV5",
 *   "type":"crossCalc",
 *   "name":"跨行计算，仅仅用于记录到日志中",
 *   "exceptionAsError":true,
 *   "logLevel": "debug",
 *   "description":"组件的描述，这个属性后台并不需要",
 *   "callParams": {
 *   }
 */
@Getter
public class OptNode {
    private final String id;
    private final String type;
    private final String name;
    private final boolean exceptionAsError;
    //目前只有在api的logLevel为info，节点的logLevel为debug，才有意义
    private final int logLevel;

    /**
     * 节点的入度， 默认为0，仅用于参数依赖时
     */
    @Setter
    private int indegree;
    private final JSONObject callParams;

    public OptNode(JSONObject nodeJson) {
        this.id = nodeJson.getString("id");
        this.type = nodeJson.getString("type");
        this.name = nodeJson.getString("name");
        this.indegree = 0;
        this.exceptionAsError = BooleanBaseOpt.castObjectToBoolean(nodeJson.get("exceptionAsError"), true);
        String logLevelTag = nodeJson.getString("logLevel");
        if("debug".equals(logLevelTag)) {
            this.logLevel = ConstantValue.LOGLEVEL_TYPE_DEBUG;
        } else if("info".equals(logLevelTag)) {
            this.logLevel = ConstantValue.LOGLEVEL_TYPE_INFO;
        }else {
            this.logLevel = ConstantValue.LOGLEVEL_TYPE_ERROR;
        }
        this.callParams = nodeJson.getJSONObject("callParams");
    }
}

