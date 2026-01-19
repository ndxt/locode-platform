package net.locode.platform.resource.po;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.orm.GeneratorTime;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;
import java.util.List;

@Data
@Entity
@Table(name = "F_DATA_CATALOG")
@Schema(title = "数据字典类别表", description="类别状态	 D:租户 S：系统，G国标  类别形式  T：树状表格 L:列表")
public class DataCatalog implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "CATALOG_CODE")
    @Schema(title = "类别代码")
    @ValueGenerator(strategy = GeneratorType.UUID22, occasion = GeneratorTime.NEW)
    private String catalogCode;

    @Column(name = "CATALOG_NAME")
    @Schema(title = "类别名称")
    private String catalogName;

    @Column(name = "CATALOG_STYLE")
    @Schema(title = "类别状态", description = "F : 框架固有的  D:租户 S：系统  G国标")
    private String catalogStyle;

    @Column(name = "CATALOG_TYPE")
    @Schema(title = "类别形式", description = "T：树状表格 L:列表")
    private String catalogType;

    @Column(name = "CATALOG_DESC")
    @Schema(title = "字典类别描述")
    private String catalogDesc;

    @Column(name = "FIELD_DESC")
    @Schema(title = "字典字段描述", description = "字段描述，不同字段用分号隔开")
    private JSONObject fieldDesc;

    @Column(name = "NEED_CACHE")
    @Schema(title = "是否需要缓存")
    private String needCache;

    @Column(name = "TOP_UNIT")
    @Schema(title = "顶级机构")
    private String topUnit;

    @Column(name = "OPT_TYPE")
    @Schema(title = "字典业务类别", description = "业务分类，使用数据字典DICTIONARY-TYPE中数据")
    private String optType;

    @Column(name = "CREATE_TIME")
    @Schema(title = "创建时间")
    private Date createTime;

    @Column(name = "LAST_UPDATE_TIME")
    @Schema(title = "更新时间")
    private Date lastUpdateTime;

    @Column(name = "creator")
    @Schema(title = "创建人")
    private String creator;

    @Column(name = "last_updator")
    @Schema(title = "更新人")
    private String lastUpdator;

    @Column(name = "SOURCE_ID")
    @Schema(title = "导入导出跟踪id")
    private String sourceId;

    @OneToMany(cascade = CascadeType.ALL, fetch = FetchType.LAZY, targetEntity = DataDictionary.class)
    @JoinColumn(name = "catalogCode", referencedColumnName = "catalogCode")
    private List<DataDictionary> dataDictionaries;

}
