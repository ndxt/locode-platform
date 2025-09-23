package net.locode.platform.framework.dicitionary;

import com.centit.support.algorithm.StringBaseOpt;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;
import org.apache.commons.lang3.StringUtils;

import java.io.Serial;
import java.io.Serializable;

@Data
@Schema(title = "数据字典项", description="数据字典项，一般用于下拉框")
public class OptionItem implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Schema(title = "字典的标签")
    private String label;
    @Schema(title = "字典的值")
    private String value;
    @Schema(title = "字典分组，或者树形字典的父类")
    private String group;
    @Schema(title = "默认值，默认选中")
    private boolean selected;
    @Schema(title = "是否无效")
    private boolean disabled;

    public OptionItem(){
        disabled = false;
        selected = false;
    }

    @Override
    public int hashCode() {
        if(label==null)
            return 0;
        return label.hashCode();
    }  
      
    @Override  
    public boolean equals(Object obj) {
        if(this==obj || value==obj)
            return true;
        if(obj==null)
            return false;

        if(obj instanceof String){
            return StringUtils.equals(StringBaseOpt.objectToString(value),
                    (String)obj);
        }

        if(obj instanceof OptionItem){
            return StringUtils.equals(StringBaseOpt.objectToString(value),
                    StringBaseOpt.objectToString(((OptionItem)obj).getValue()));
        }

        return StringUtils.equals(StringBaseOpt.objectToString(value),
                StringBaseOpt.objectToString(obj));
    }
    
    
}
