package net.locode.platform.framework.dictionary;

import lombok.Data;
import org.apache.commons.lang3.StringUtils;

import java.io.Serial;
import java.io.Serializable;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

@Data
public class DictionaryMapColumn implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    /**原始数据字段名*/
    private String fieldName;
    /**新增数据字段名*/
    private String mapFieldName;
    /**数据字典类别代码*/
    private String dictCatalog;

    private boolean isExpression;

    public DictionaryMapColumn(){
        fieldName = null;
        mapFieldName = null;
        isExpression = false;
    }

    /**
     * @param fn 原始数据字段名
     * @param mfn 新增数据字段名
     * @param catalog 数据字典类别代码
     */
    public DictionaryMapColumn(String fn, String mfn, String catalog){
        fieldName = fn;
        mapFieldName = mfn;
        dictCatalog = catalog;
        isExpression = false;
    }

    public static List<DictionaryMapColumn> mapAnnotation(String fn, DictionaryMap dictionaryMap){
        if(/*dictionaryMap.value()==null ||*/ dictionaryMap.value().length==0)
            return null;
        List<DictionaryMapColumn> columns = new ArrayList<>(dictionaryMap.value().length);
        String [] fieldNames = dictionaryMap.fieldName();
        int i=0;
        for(String sValue : dictionaryMap.value()){
            DictionaryMapColumn col = new DictionaryMapColumn();
            col.setFieldName(fn);
            col.setDictCatalog(sValue);
            col.setExpression(dictionaryMap.isExpression());
            col.setMapFieldName(
                /*fieldNames !=null &&*/ fieldNames.length>i && StringUtils.isNotBlank(fieldNames[i])?
                    fieldNames[i] : fn+ "Aux"+i);
            columns.add(col);
            i++;
        }
        return columns;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof DictionaryMapColumn)) return false;
        DictionaryMapColumn that = (DictionaryMapColumn) o;
        return Objects.equals(getFieldName(), that.getFieldName()) &&
            Objects.equals(getMapFieldName(), that.getMapFieldName());
    }

    @Override
    public int hashCode() {
        return Objects.hash(getFieldName(), getMapFieldName());
    }

}
