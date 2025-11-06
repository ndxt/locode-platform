package net.locode.platform.dde.model;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.annotation.JSONField;
import com.centit.support.algorithm.CollectionsOpt;

import java.io.Serial;
import java.io.Serializable;
import java.lang.reflect.Array;
import java.util.*;

/**
 * 数据集类
 * 用于封装业务操作中的数据集合，可以是单个数据记录、二维表或标量数据
 */
public class DataSet implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;
    public static final String SINGLE_DATA_FIELD_NAME = "data";
    public static final String DATA_SET_TYPE_TABLE = "T";

    /**
     * 数据集中的数据
     * 是一个 对象（Map）列表；可以类比为JSONArray
     */
    protected Object data;

    /**
     * 默认构造函数
     */
    public DataSet() {
        this.data = null;// Collections.emptyList();
    }

    /**
     * 构造函数
     * @param data 数据对象
     */
    public DataSet(Object data) {
        if(data instanceof DataSet){
            this.data = ((DataSet) data).getData();
        } else {
            this.data = data;
        }
    }

    /**
     * 转换为DataSet对象
     * @param data 数据对象
     * @return DataSet 数据集对象
     */
    public static DataSet toDataSet(Object data) {
        if(data instanceof DataSet){
            return (DataSet) data;
        }
        if(data instanceof Map){
            Map<String, Object> objectMap = (Map<String, Object>)data;
            if( objectMap.containsKey("dataSetName") && objectMap.containsKey("data")){
                JSONObject jobj = (JSONObject)JSON.toJSON(data);
                return JSON.toJavaObject(jobj, DataSet.class);
            }
        }
        return new DataSet(data);
    }

    /**
     * 构造函数
     * @param dataSetName 数据集名称
     * @param data 数据对象
     */
    public DataSet(String dataSetName, Object data) {
        if(data instanceof DataSet){
            this.data = ((DataSet) data).getData();
        } else {
            this.data = data;
        }
    }

    /**
     * 返回 DataSet 的类型
     * 二维表 T(table)、单个数据记录 R(row)、
     * 标量数据 S(scalar)、 E 空的(empty)
     *
     * @return DataSet 的类型
     */
    @JSONField(serialize = false)
    public String getDataSetType() {
        if (this.data == null) {
            return "E"; //empty
        }
        if (this.data instanceof Collection) {
            //Collection<?> objects = ((Collection<?>)this.data);
            return DATA_SET_TYPE_TABLE; //二维表 T(table)
        }
        if (this.data instanceof Map) {
            return "R"; // 单个数据记录 R(row)
        }

        Class<?> clazz = this.data.getClass();
        if (clazz.isArray() && !(this.data instanceof byte[])
            && !(this.data instanceof char[])) {
            return DATA_SET_TYPE_TABLE;
        }
        return "S"; //标量数据 S(scalar)
    }

    /**
     * 获取数据列表
     * @return List<Map<String, Object>> 数据列表
     */
    @JSONField(serialize = false)
    public List<Map<String, Object>> getDataAsList() {
        if (this.data == null) {
            return Collections.emptyList();
        }
        if (this.data instanceof List<?> objects) {
            if (objects.isEmpty()) {
                //noinspection unchecked
                return (List<Map<String, Object>>) objects;
            }
            //只检查第一个，应该检查多个
            Object firstRow = objects.get(0);
            if (firstRow instanceof Map) {
                //noinspection unchecked
                return (List<Map<String, Object>>) objects;
            } /*else {
                List<Map<String, Object>> objList = new ArrayList<>(objects.size());
                for(Object obj : objects) {
                    objList.add(CollectionsOpt.objectToMap(obj));
                }
                return objList;
            }*/
        }

        if (this.data instanceof Collection<?> objects) {
            List<Map<String, Object>> objList = new ArrayList<>(objects.size());
            for (Object obj : objects) {
                objList.add(CollectionsOpt.objectToMap(obj));
            }
            return objList;
        }

        Class<?> clazz = this.data.getClass();
        if (clazz.isArray() && !(this.data instanceof byte[])
            && !(this.data instanceof char[])) {
            int len = Array.getLength(this.data);
            if (len > 0) {
                List<Map<String, Object>> objList = new ArrayList<>(len);
                for (int i = 0; i < len; i++) {
                    objList.add(CollectionsOpt.objectToMap(Array.get(this.data, i)));
                }
                return objList;
            }
            return Collections.emptyList();
        }

        return CollectionsOpt.createList(CollectionsOpt.objectToMap(this.data));
    }

    /**
     * @return 数据集大小
     */
    @JSONField(serialize = false)
    public int getSize() {
        if (this.data == null) {
            return 0;
        }
        if (this.data instanceof Collection) {
            return ((Collection<?>) this.data).size();
        }

        Class<?> clazz = this.data.getClass();
        if (clazz.isArray() && !(this.data instanceof byte[])
            && !(this.data instanceof char[])) {
            return Array.getLength(this.data);
        }

        return 1;
    }

    /**
     * 获取第一行数据
     * @return Map<String, Object> 第一行数据映射
     */
    @JSONField(serialize = false)
    public Map<String, Object> getFirstRow() {
        if (this.data == null) {
            return Collections.emptyMap();
        }
        if (this.data instanceof Collection<?> objects) {
            if (objects.isEmpty()) {
                return Collections.emptyMap();
            }
            return CollectionsOpt.objectToMap(objects.iterator().next());
        }
        return CollectionsOpt.objectToMap(this.data);
    }

    /**
     * 获取第一个数据
     * @return Object 第一个数据对象
     */
    @JSONField(serialize = false)
    public Object getFirstData() {
        if (this.data == null) {
            return null;
        }
        if (this.data instanceof Collection<?> objects) {
            if (objects.isEmpty()) {
                return null;
            }
            return objects.iterator().next();
        }
        return this.data;
    }


    /**
     * 设置数据
     * @param data 数据对象
     */
    public void setData(Object data) {
        this.data = data;
    }

    /**
     * 数据集中的数据
     *
     * @return 存储的原始对象
     */
    public Object getData() {
        return this.data;
    }

    /**
     * 转换为JSON字符串
     * @return String JSON字符串
     */
    public String toJSONString(){
        return JSON.toJSONString(this.data);
    }

    /**
     * 转换为调试字符串
     * @return String 调试字符串
     */
    public String toDebugString(){
        String jsonStr = JSON.toJSONString(this.data);
        if(jsonStr.length()<=10*1024){
            return jsonStr;
        }
        if(this.data instanceof List<?> list){
            int s = list.size();
            if(s<=1) return "DataSet content is to large";
            s = 6*1024 * s / jsonStr.length();
            if(s<1) s = 1;
            JSONArray jsonArray = new JSONArray(s);
            for(int i=0;i<s;i++){
                jsonArray.add(list.get(i));
            }
            jsonStr = jsonArray.toJSONString();
            if(jsonStr.length()<=10*1024){
                return jsonStr;
            }
        }
        return "DataSet content is to large";
    }
}
