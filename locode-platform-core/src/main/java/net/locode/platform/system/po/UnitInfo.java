package net.locode.platform.system.po;

import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.dictionary.DictionaryMap;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "F_UNIT_INFO")
@Schema(title = "机构信息")
public class UnitInfo implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "UNIT_CODE")
    @Schema(title = "机构代码")
    @ValueGenerator(strategy = GeneratorType.RANDOM_ID, value = "7:D")
    private String unitCode;

    @Column(name = "TOP_UNIT")
    @Schema(title = "租户顶级机构")
    private String topUnit;

    @Column(name = "PARENT_UNIT")
    @Schema(title = "上级机构")
    private String parentUnit;

    @Column(name = "UNIT_PATH")
    @Schema(title = "机构层级关系树")
    private String unitPath;

    @Column(name = "UNIT_TYPE")
    @Schema(title = "机构类别")
    @DictionaryMap(fieldName="unitTypeText", value = ConstValueRepo.DATA_CATALOG_UNIT_TYPE)
    private String unitType;

    @Column(name = "UNIT_STATUS")
    @Schema(title = "机构状态", description = "是否生效 T:生效 F:失效 A:新建可以删除")
    private String unitStatus;

    @Column(name = "UNIT_NAME")
    @Schema(title = "机构名称")
    private String unitName;

    @Column(name = "SOCIAL_CREDIT_ID")
    @Schema(title = "统一社会信用代码")
    private String socialCreditId;

    @Column(name = "ENGLISH_NAME")
    @Schema(title = "英文名(外文名）")
    private String englishName;

    @Column(name = "UNIT_SHORT_NAME")
    @Schema(title = "机构简称")
    private String unitShortName;

    @Column(name = "UNIT_WORD")
    @Schema(title = "机构自定义编码, 用于LDAP绑定")
    private String unitWord;

    @Column(name = "UNIT_TAG")
    @Schema(title = "机构标记", description = "用户第三方系统管理")
    private String unitTag;

    @Column(name = "UNIT_ORDER")
    @Schema(title = "机构排序")
    private Long unitOrder;

    @Column(name = "UNIT_GRADE")
    @Schema(title = "机构等级")
    private Long unitGrade;

    @Column(name = "DEP_NO")
    @Schema(title = "机构编码", description = "组织机构代码：")
    private String depNo;

    @Column(name = "UNIT_DESC")
    @Schema(title = "机购描述")
    private String unitDesc;

    @Column(name = "creator")
    @Schema(title = "创建人")
    private String creator;

    @Column(name = "CREATE_TIME")
    @Schema(title = "创建时间")
    private Date createTime;

    @Column(name = "last_updator")
    @Schema(title = "最后更新人员")
    private String lastUpdator;

    @Column(name = "LAST_UPDATE_TIME")
    @Schema(title = "更新时间")
    private Date lastUpdateTime;
}
