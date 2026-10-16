package net.locode.platform.framework.logbook;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.search.annotation.ESField;
import com.centit.search.annotation.ESType;
import com.centit.search.document.ESDocument;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.StringBaseOpt;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.dictionary.DictionaryMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.Date;
import java.util.HashMap;
import java.util.Map;

/**
 * 双写注解：ES 场景按 @ESType 写索引；framework.elastic-search.enabled=false 时
 * 由 DbOptLogManagerImpl 按本注解映射写 f_operation_log 表（OPT_TIME 为 epoch 毫秒）。
 */
@Data
@Entity
@Table(name = "f_operation_log")
@ESType(indexName = "operation_logs", shards = 5)
public class OperationLog implements ESDocument {
    /**
     * 操作日志
     */
    public static final String LEVEL_INFO = "0";
    /**
     * 错误提示
     */
    public static final String LEVEL_ERROR = "1";
    /**
     * 警告信息
     */
    public static final String LEVEL_WARN = "2";

    /**
     * 调试信息
     */
    public static final String LEVEL_DEBUG = "3";

    /**
     * 只能同一机构查看的日志
     */
    public static final String LEVEL_SECURITY_UNIT = "4";

    /**
     * 只能自己查看的日志
     */
    public static final String LEVEL_SECURITY_USER = "5";

    private static Logger logger = LoggerFactory.getLogger(OperationLog.class);
    /**
     * 系统日志操作
     */
    public static final String P_OPT_LOG_METHOD = "OPT_LOG_METHOD";
    public static final String P_OPT_LOG_METHOD_C = "create";
    public static final String P_OPT_LOG_METHOD_U = "update";
    public static final String P_OPT_LOG_METHOD_D = "delete";

    //es id 日志主键
    @Id
    @Column(name = "LOG_ID")
    @ESField(type = "keyword")
    private  String  logId;

    /**
     * 日志级别，用户可以自己解释这个属性
     */
    @Column(name = "LOG_LEVEL")
    @ESField(type = "keyword")
    private String logLevel;

    /**
     * 操作用户
     */
    @DictionaryMap(value = "userCode", fieldName = "userName")
    @Column(name = "USER_CODE")
    @ESField(type = "keyword")
    private String userCode;

    /**
     * 操作用户所属机构
     */
    @DictionaryMap(value = "unitCode", fieldName = "unitName")
    @Column(name = "UNIT_CODE")
    @ESField(type = "keyword")
    private String unitCode;

    @Column(name = "TOP_UNIT")
    @ESField(type = "keyword")
    private String topUnit;
    /**
     * 同一个请求同一个 协作号，主要用于调试和跟踪
     */
    @Column(name = "CORRELATION_ID")
    @ESField(type = "keyword")
    private String correlationId;

    /**
     * 操作时间
     */
    @Column(name = "OPT_TIME")
    @ESField(type = "date")
    private Long optTime;

    /**
     * 业务系统编号
     */
    @Column(name = "APPLICATION_ID")
    @ESField(type = "keyword")
    private String applicationId;

    /**
     * 操作业务编号
     */
    @Column(name = "MODULE_ID")
    @ESField(type = "keyword")
    private String moduleId;

    /**
     * 业务操作方法
     */
    @Column(name = "OPT_METHOD")
    @ESField(type = "keyword")
    private String optMethod;

    /**
     * 业务对象组件，复合主键用&amp;连接格式与url参数类似
     */
    @Column(name = "OPT_TAG")
    @ESField(type = "keyword")
    private String optTag;

    @Column(name = "LOGIN_IP")
    @ESField(type = "keyword")
    private String loginIp;

    /**
     * 日志内容描述; 也可以是json
     */
    @Column(name = "OPT_CONTENT")
    @ESField(type = "text", query = true, highlight = true, analyzer = "ik_smart")
    private String optContent;

    /**
     * 更新前旧值，json格式，这个字段不是必须的
     */
    @Column(name = "NEW_VALUE")
    @ESField(type = "text", query = true, highlight = true, analyzer = "ik_smart")
    private String newValue;

    /**
     * 更新后新值，json格式，这个字段不是必须的
     */
    @Column(name = "OLD_VALUE")
    @ESField(type = "text", query = true, highlight = true, analyzer = "ik_smart")
    private String oldValue;

    @Override
    public String obtainDocumentId() {
        return this.logId;
    }

    @Override
    public JSONObject toJSONObject() {
        return JSONObject.from(this);
    }

    @Override
    public String toString(){
        return JSON.toJSONString(this);
    }

    public OperationLog() {
        this.logLevel = LEVEL_INFO;
        this.applicationId =  ConstValueRepo.LOCODE_APPLICATION_ID;
        this.optTime = DatetimeOpt.currentUtilDate().getTime();
    }

    public static OperationLog create(){
        return new OperationLog();
    }

    public OperationLog level(String logLevel){
        this.logLevel = logLevel;
        return this;
    }

    public OperationLog user(String userCode){
        this.userCode = userCode;
        return this;
    }

    public OperationLog unit(String unitCode){
        this.unitCode = unitCode;
        return this;
    }

    public OperationLog correlation(String correlationId){
        this.correlationId = correlationId;
        return this;
    }

    public OperationLog topUnit(String topUnit){
        this.topUnit = topUnit;
        return this;
    }

    public OperationLog application(String applicationId){
        this.applicationId = applicationId;
        return this;
    }

    public OperationLog module(String moduleId){
        this.moduleId = moduleId;
        return this;
    }

    public OperationLog method(String smethod){
        this.optMethod = smethod;
        return this;
    }

    public OperationLog tag(String optTag){
        this.optTag = optTag;
        return this;
    }

    public OperationLog time(Date optTime){
        this.optTime = optTime.getTime();
        return this;
    }

    public OperationLog content(String scontent){
        this.optContent = scontent;
        return this;
    }

    private static String castObjectToJsonStr(Object newValue){
        if(newValue == null){
            return null;
        }
        if(newValue instanceof String stringValue) {
            return stringValue;
        }
        return JSON.toJSONString(newValue);
    }

    public OperationLog newObject(Object obj){
        this.newValue = StringBaseOpt.castObjectToString(obj);//castObjectToJsonStr(obj);
        return this;
    }

    public OperationLog oldObject(Object obj){
        this.oldValue = StringBaseOpt.castObjectToString(obj);//castObjectToJsonStr(obj);
        return this;
    }

    /**
     * 更新后新值，json格式，这个字段不是必须的
     */
    public OperationLog loginIp(String loginIp){
        this.loginIp = loginIp;
        return this;
    }

    public void makeDifference(Object oldObj, Object newObj){
        if(newObj==null || oldObj==null){
            this.newValue = castObjectToJsonStr(newObj);
            this.oldValue = castObjectToJsonStr(oldObj);
            return;
        }

        Map<String,Object> oldObjMap = CollectionsOpt.objectToMap(oldObj);
        Map<String,Object> newObjMap = CollectionsOpt.objectToMap(newObj);

        Map<String,Object> newTempValue = new HashMap<>();
        Map<String,Object> oldTempValue = new HashMap<>();
        for(Map.Entry<String,Object> ent: newObjMap.entrySet()){
           if(!oldObjMap.containsKey(ent.getKey())){
               newTempValue.put(ent.getKey(), ent.getValue());
           }
        }

        for(Map.Entry<String,Object> ent: oldObjMap.entrySet()){
            Object newP = newObjMap.get(ent.getKey());
            if(newP == null){
                oldTempValue.put(ent.getKey(), ent.getValue());
            } else if(!newP.equals(ent.getValue())){
                oldTempValue.put(ent.getKey(), ent.getValue());
                newTempValue.put(ent.getKey(), newP);
            }
        }

        this.newValue = JSON.toJSONString(newTempValue);
        this.oldValue = JSON.toJSONString(oldTempValue);
    }

}
