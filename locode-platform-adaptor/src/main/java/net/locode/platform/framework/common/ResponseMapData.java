package net.locode.platform.framework.common;

import com.centit.support.common.ObjectException;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 响应 http 请求 返回的数据，可以用Map返回多个数据
 */
@SuppressWarnings("unused")
public class ResponseMapData extends ResponseSingleData {

    public ResponseMapData() {
        super();
    }

    public ResponseMapData(int nCode) {
        super(nCode);
    }

    public ResponseMapData(String message) {
        super(message);
    }

    public ResponseMapData(int nCode, String message) {
        super(nCode, message);
    }

    public static ResponseMapData makeResponseData(Map<String, Object> resMapData){
        ResponseMapData resData = new ResponseMapData();
        resData.setData(resMapData);
        return resData;
    }

    @SuppressWarnings("unchecked")
    @Override
    public Map<String, Object> getData() {
        return (Map<String, Object>) data;
    }

    @Override
    public void setData(Object objValue) {
        if(! (objValue instanceof Map)){
            throw new ObjectException(I18nAdaptorSupport.getMessage("adaptor.611.param_must_be_map"));
        }
        this.data = objValue;
    }

    @SuppressWarnings("unchecked")
    public void addResponseData(String sKey, Object objValue) {
        if(data == null ){
            data = new LinkedHashMap<>();
        }
        ((Map<String, Object>) data).put(sKey, objValue);
    }

    @SuppressWarnings("unchecked")
    public Object getResponseData(String sKey) {
        if( this.data == null){
            return null;
        }
        return ((Map<String, Object>) data).get(sKey);
    }
}
