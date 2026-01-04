package net.locode.platform.resource.po;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "F_DATA_DICTIONARY")
@Schema(title = "数据字典", description="数据字典：存放一些常量数据 比如出物提示信息，还有一些 代码与名称的对应表，比如 状态，角色名，头衔 等等数据字典中的每个字段用户都可以根据自己的需要自解释其意义。")
public class DataDictionary implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "CATALOG_CODE")
    @Schema(title = "类别代码")
    private String catalogCode;

    @Id
    @Column(name = "DATA_CODE")
    @Schema(title = "数据代码")
    private String dataCode;

    @Column(name = "PARENT_CODE")
    @Schema(title = "附加代码", description = "树型字典的父类代码")
    private String parentCode;

    @Column(name = "EXTRA_CODE")
    @Schema(title = "附加代码2", description = "默认的排序字段")
    private String extraCode;

    @Column(name = "DATA_STATUS")
    @Schema(title = "标志状态", description = "T 正常，F 已停用，用户可以自解释这个字段")
    private String dataStatus;

    @Column(name = "DATA_VALUE")
    @Schema(title = "数据值")
    private String dataValue;

    @Column(name = "DATA_STYLE")
    @Schema(title = "属性", description = "F : 框架固有的 U:用户 S：系统  G国标")
    private String dataStyle;

    @Column(name = "DATA_DESC")
    @Schema(title = "备注")
    private String dataDesc;

    @Column(name = "DATA_ORDER")
    @Schema(title = "数据排序", description = "排序字段")
    private Integer dataOrder;

    @Column(name = "LAST_UPDATE_TIME")
    @Schema(title = "最后修改时间")
    private Date lastUpdateTime;


    @Transient
    private JSONObject jsonData;
    public String getLocalDataValue(String lang) {
        if(dataValue==null)
            return null;
        if(jsonData==null){
            if(this.dataValue.startsWith("{") && this.dataValue.endsWith("}"))
                jsonData= JSON.parseObject(dataValue);
            else
                return dataValue;
        }
        String sRet=null;
        if(jsonData!=null){
            if(lang==null) {
                sRet = jsonData.getString("zh_CN");
            } else {
                sRet =jsonData.getString(lang);
                if(sRet==null) {
                    sRet = jsonData.getString("zh_CN");
                }
            }
        }
        return sRet;
    }
}
