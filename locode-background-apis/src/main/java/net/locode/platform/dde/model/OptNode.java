package net.locode.platform.dde.model;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.BooleanBaseOpt;
import lombok.Getter;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.ConstantValue;

/**
 * 业务处理节点描述
 * "id":"VKRRQwV5",
 *   "type":"crossCalc",
 *   "name":"跨行计算",
 *   "exceptionAsError":true,
 *   "logLevel": "debug",
 */
@Getter
public class OptNode {
    private final String id;
    private final String type;
    private final String name;
    private final boolean exceptionAsError;
    private final int logLevel;
    private final JSONObject callParams;

    public OptNode(JSONObject nodeJson) {
        this.id = nodeJson.getString("id");
        this.type = nodeJson.getString("type");
        this.name = nodeJson.getString("name");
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

    /**
     * 获取模块调用参数， 参数的形式如下：
     *  {
     *      param1: "常量值1，这种情况直接返回"，
     *      param2: { //这是一个复杂的值说明，所以下面分多钟情况说明，它们通过类型区分：
     *          "type": "expression",
     *          "expression": "这是一个计算表达是",
     *      },
     *      param3: {
     *          "type": "json",
     *          "json": {
     *              "param1": "json 对象"，
     *          }
     *      },
     *      param4: {
     *          "type": "json-template",
     *               "template": {
     *                   "param1": "需要转换的json模版"，
     *                }
     *      },
     *      param5: {
     *          "type": "map",
     *          "map": {
     *              "param1": "map对象"，
     *          }
     *      },
     *      param6: {
     *          "type": "listAsMap",
     *          "listAsMap": [
     *           {  key: "map的key"，
     *             value:"map的value",
     *             expression: "value的表达式，优先级高于value"
     *            }
     *          ]
     *      }
     *  }
     * @param varTrains 变量转换器
     * @param paramName 参数名
     * @return 参数值
     */
    public Object getParam(BizModelJSONTransform varTrains, String paramName) {
        Object obj = callParams.get(paramName);
        if(obj instanceof JSONObject jsonObject){
            String type = jsonObject.getString("type");
            switch (type) {}
        }
        return obj;
    }

    /**
     * 获取文件参数
     * @param varTrains 变量转换器
     * @param paramName 参数名
     * @return 文件值
     */
    public Object getFileParam(BizModelJSONTransform varTrains, String paramName) {
        Object obj = callParams.get(paramName);
        if(obj instanceof JSONObject jsonObject){

        }
        return obj;
    }

    /**
     * 获取赋值参数，作为赋值目标
     * @param varTrains 变量转换器
     * @param paramName 参数名
     * @return 用于赋值的变量
     */
    public Object getRightValue(BizModelJSONTransform varTrains, String paramName) {
        Object obj = callParams.get(paramName);
        if(obj instanceof JSONObject jsonObject){

        }
        return obj;
    }
    public String getStringParam(BizModelJSONTransform varTrains, String paramName, String defaultValue) {
        return callParams.getString(paramName);
    }
}
