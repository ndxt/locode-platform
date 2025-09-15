package net.locode.platform.framework.dicitionary;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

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
}