package net.locode.platform.framework.common;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Getter;
import lombok.Setter;
import net.locode.platform.framework.dictionary.DictionaryMapUtils;
import org.apache.commons.lang3.StringUtils;

import java.util.Collection;


/**
 * 功能，创建作为分页查询的返回结果，结果包括objList数据部分和pageDesc分页信息部分
 * 这个对象还复制对 返回结果中的内容进行 数据字段转换 和 字段属性过滤功能
 * @param <T> 模板对象，对于JSONArray来说这个对象就是 Object
 */
@Schema(title = "分页查询返回结果", description="分页查询返回结果")
public class PageQueryResult<T> implements ToResponseData {
    // 同 BaseController.OBJLIST 耦合代码
    public static final String OBJECT_LIST_LABEL = "objList";
    // 同 BaseController.PAGE_DESC 耦合代码
    public static final String PAGE_INFO_LABEL = "pageDesc";

    @Setter
    @Getter
    @Schema(title = "查询结果")
    private Collection<T> objList;
    @Setter
    @Getter
    @Schema(title = "分页信息")
    private PageDesc pageDesc;

    @Setter
    private String topUnit;

    // 是否做数据字段映射
    private boolean mapDictionary;
    // 属性过滤器，如果不为null则只有类表中的字段才会被返回
    private String[] filterFields;

    private PageQueryResult(){
    }

    private static <D> PageQueryResult<D>
    innerCreateResult(String topUnit, Collection<D> objList, PageDesc pageDesc, boolean mapDict, String[] filterFields){
        assert !mapDict || StringUtils.isNotBlank(topUnit);
        PageQueryResult<D> result = new PageQueryResult<>();
        result.topUnit = topUnit;
        result.objList = objList;
        result.pageDesc = pageDesc;
        result.mapDictionary = mapDict;
        result.filterFields = filterFields;
        return result;
    }

    /**
     * 将对象转换为分页返回结果
     * @param objList 查询返回结果，需要 Collection 类型，并且类别中的对象不能为null
     * @param pageDesc 分页信息
     * @param filterFields 属性过滤器，只有这个列表中的属性才会被返回
     * @param <D> 对象类型
     * @return ToResponseData 用于 WarpUpResponseBody 的处理
     */
    public static <D> PageQueryResult<D>
    createResult(Collection<D> objList, PageDesc pageDesc, String[] filterFields){
        return innerCreateResult(null, objList, pageDesc, false, filterFields);
    }

    /**
     * 将对象转换为分页返回结果， 对象上如果有DictionaryMap注解的属性，将别数据转换为指定的属性添加到JSON中
     * @param objList 查询返回结果，需要 Collection 类型，并且类别中的对象不能为null
     * @param pageDesc 分页信息
     * @param filterFields 属性过滤器，只有这个列表中的属性才会被返回
     * @param <D> 对象类型
     * @return ToResponseData 用于 WarpUpResponseBody 的处理
     */
    public static <D> PageQueryResult<D>
    createResultMapDict(String topUnit, Collection<D> objList, PageDesc pageDesc, String[] filterFields){
        return innerCreateResult(topUnit, objList, pageDesc, true, filterFields);
    }

    /**
     * 将对象转换为分页返回结果
     * @param objList 查询返回结果，需要 Collection 类型，并且类别中的对象不能为null
     * @param pageDesc 分页信息
     * @param <D> 对象类型
     * @return ToResponseData 用于 WarpUpResponseBody 的处理
     */
    public static <D> PageQueryResult<D>
    createResult(Collection<D> objList, PageDesc pageDesc){
        return innerCreateResult(null, objList, pageDesc, false, null);
    }

    /**
     * 将对象转换为分页返回结果， 对象上如果有DictionaryMap注解的属性，将别数据转换为指定的属性添加到JSON中
     * @param objList 查询返回结果，需要 Collection 类型，并且类别中的对象不能为null
     * @param pageDesc 分页信息
     * @param <D> 对象类型
     * @return ToResponseData 用于 WarpUpResponseBody 的处理
     */
    public static <D> PageQueryResult<D>
    createResultMapDict(String topUnit, Collection<D> objList, PageDesc pageDesc){
        return innerCreateResult(topUnit, objList, pageDesc, true, null);
    }

    /**
     * 将对象转换为分页返回结果
     * @param objList 查询返回结果，需要 Collection 类型，并且类别中的对象不能为null
     * @param pageDesc 分页信息
     * @return ToResponseData 用于 WarpUpResponseBody 的处理
     */
    public static PageQueryResult<Object>
    createJSONArrayResult(JSONArray objList, PageDesc pageDesc){
        return innerCreateResult(null, objList, pageDesc, false, null);
    }

    /**
     * 将对象转换为分页返回结果
     * @param objList 查询返回结果，需要 Collection 类型，并且类别中的对象不能为null
     * @param pageDesc 分页信息
     * @param filterFields 属性过滤器，只有这个列表中的属性才会被返回
     * @return ToResponseData 用于 WarpUpResponseBody 的处理
     */
    public static PageQueryResult<Object>
    createJSONArrayResult(JSONArray objList, PageDesc pageDesc, String[] filterFields){
        return innerCreateResult(null, objList, pageDesc, false, filterFields);
    }
    /**
     * 将对象转换为分页返回结果
     * @param objList 查询返回结果，需要 Collection 类型，并且类别中的对象不能为null
     * @param pageDesc 分页信息
     * @param objTypes 需要做数据字典映射的对象，可以是多个
     * @return ToResponseData 用于 WarpUpResponseBody 的处理
     */
    public static PageQueryResult<Object>
    createJSONArrayResult(String topUnit, JSONArray objList, PageDesc pageDesc, Class<?>... objTypes){
        return innerCreateResult(null,
                DictionaryMapUtils.mapJsonArray(topUnit, objList, objTypes),
                pageDesc, false, null);
    }

    /**
     * 将对象转换为分页返回结果
     * @param objList 查询返回结果，需要 Collection 类型，并且类别中的对象不能为null
     * @param pageDesc 分页信息
     * @param filterFields 属性过滤器，只有这个列表中的属性才会被返回
     * @param objTypes 需要做数据字典映射的对象，可以是多个
     * @return ToResponseData 用于 WarpUpResponseBody 的处理
     */
    public static PageQueryResult<Object>
    createJSONArrayResult(String topUnit, JSONArray objList, PageDesc pageDesc, String[] filterFields, Class<?>... objTypes){
        return innerCreateResult(null,
                DictionaryMapUtils.mapJsonArray(topUnit, objList, objTypes),
                pageDesc, false, filterFields);
    }


    public static Object objectToJSON( Object obj, String[] fields){
        if(obj==null)
            return null;
        Object json = JSON.toJSON(obj);
        if(fields==null || fields.length==0){
            return json;
        }

        if(json instanceof JSONObject jsonObj){
            JSONObject newJsonObj = new JSONObject();
            for(String fieldName : fields ){
                newJsonObj.put(fieldName, jsonObj.get(fieldName));
            }
            return newJsonObj;
        }
        return json;
    }

    public static JSONArray objectsToJSONArrayNotMapDict(Collection<? extends Object> objs, String[] fields){
        JSONArray ja = new JSONArray();
        if(objs==null||objs.isEmpty())
            return ja;
        for(Object obj : objs){
            ja.add(objectToJSON(obj, fields));
        }
        return ja;
    }

    @Override
    public ResponseData toResponseData(){

        ResponseMapData respData = new ResponseMapData();
        if(this.mapDictionary){
            respData.addResponseData(PageQueryResult.OBJECT_LIST_LABEL,
                    DictionaryMapUtils.objectsToJSONArray(this.topUnit, this.objList, this.filterFields));
        } else {
            if(this.filterFields != null && this.filterFields.length > 0){
                respData.addResponseData(PageQueryResult.OBJECT_LIST_LABEL,
                        objectsToJSONArrayNotMapDict(this.objList, this.filterFields));
            }else {
                respData.addResponseData(PageQueryResult.OBJECT_LIST_LABEL, this.objList);
            }
        }
        respData.addResponseData(PageQueryResult.PAGE_INFO_LABEL, this.pageDesc);

        return respData;
    }

}
