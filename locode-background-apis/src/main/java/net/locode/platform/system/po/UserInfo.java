package net.locode.platform.system.po;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.annotation.JSONField;
import com.centit.support.database.orm.GeneratorCondition;
import com.centit.support.database.orm.GeneratorTime;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import com.centit.support.security.DesensitizeOptUtils;
import com.centit.support.security.SecurityOptUtils;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import jakarta.validation.constraints.*;
import lombok.Data;
import org.apache.commons.lang3.StringUtils;
import java.util.Date;

/**
 * FUserinfo entity.
 *
 * @author MyEclipse Persistence Tools
 */
// 系统用户信息表
@Data
@Entity
@Table(name = "F_USERINFO")
@Schema(name="系统用户信息对象",description="系统用户信息对象 UserInfo")
public class UserInfo implements java.io.Serializable{
    // Fields
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "USER_CODE")
    @ValueGenerator(strategy = GeneratorType.RANDOM_ID, value = "11:U")
    @Schema(title = "用户代码",name = "userCode")
    private String userCode; // 用户代码

    //密码不参与返回序列化
    @JSONField(serialize = false)
    @Column(name = "USER_PIN")
    @Size(max = 100)
    @Schema(title = "用户密码",name = "userPin")
    private String userPin; // 用户密码

    @Column(name = "IS_VALID")
    @NotBlank
    @Pattern(regexp = "[TFAW]")
    @Schema(title = "是否生效 T:生效 F:失效 A:新建可以删除,W未加入任何组织",name = "isValid",required = true)
    private String isValid; // 状态


    @Column(name = "USER_TYPE")
    @Size(max = 1)
    @Schema(title = "和数据字典关联，业务系统可以自行解释这个字段", name = "userType")
    private String userType; // 用户类别

    @Column(name = "LOGIN_NAME")
    @NotBlank
    @Size(max = 100)
    @Schema(title = "用户登录名 字段不能为空",name = "loginName",required = true)
    private String loginName; // 用户登录名

    @Column(name = "USER_NAME")
    @NotBlank
    @Size(max = 300)
    @Schema(title = "用户姓名 字段不能为空",name = "userName",required = true)
    private String userName; // 用户姓名

    @Column(name = "ENGLISH_NAME")
    @Size(max = 300)
    @Schema(title = "用户英文姓名",name = "englishName")
    private String englishName;// 用户英文姓名

    @Column(name = "USER_DESC")
    @Size(max = 256)
    private String userDesc; // 用户描述

    @Column(name = "LOGIN_TIMES")
    private Long loginTimes; // 登录次数

    @Column(name = "ACTIVE_TIME")
    @Temporal(TemporalType.DATE)
    private Date activeTime; // 最后一次登录时间

    @Column(name = "PWD_EXPIRED_TIME")
    @Temporal(TemporalType.DATE)
    private Date pwdExpiredTime; // 密码失效时间

    @Column(name = "REG_EMAIL")
    @Email
    @Size(max = 60)
    private String regEmail; // 注册email

    @Column(name = "USER_PWD")
    @Size(max = 20)
    @JSONField(serialize = false)
    private String userPwd;

    @Column(name = "REG_CELL_PHONE")
    @Size(max = 15)
    private String regCellPhone;

    @Column(name="ID_CARD_NO")
    @Size(max=20,message="大于{max}")
    private String idCardNo;

    @Column(name = "USER_WORD")
    @Size(max = 100)
    private String userWord;

    @Column(name = "USER_TAG")
    @Size(max = 200)
    private String userTag;

    @Column(name = "USER_ORDER")
    @Max(value = 99999)
    private Long userOrder; // 用户排序

    /**
     * 顶级机构，用于帐套、租户管理
     */
    @Column(name = "TOP_UNIT")
    @Size(max = 32)
    private String topUnit; // 顶级机构，用于帐套

    @Column(name = "PRIMARY_UNIT")
    //@DictionaryMap(fieldName = "primaryUnitName", value = "unitCode")
    private String primaryUnit;

    @Column(name = "CREATE_DATE", nullable = false)
    @Temporal(TemporalType.TIMESTAMP)
    @ValueGenerator( strategy= GeneratorType.FUNCTION, value = "today()")
    protected Date createDate;

    /**
     * CREATOR(创建人) 创建人
     */
    @Column(name = "CREATOR")
    @Size(max = 32)
    private String  creator;
    /**
     * UPDATOR(更新人) 更新人
     */
    @Column(name = "UPDATOR")
    @Size(max = 32)
    private String  updator;
    /**
     * UPDATEDATE(更新时间) 更新时间
     */
    @Column(name = "UPDATE_DATE")
    @ValueGenerator(strategy = GeneratorType.FUNCTION, occasion = GeneratorTime.NEW_UPDATE,
            condition = GeneratorCondition.ALWAYS, value="today()" )
    private Date  updateDate;


    @Column(name = "CURRENT_STATION_ID")
    @Size(max = 32)
    private String  currentStationId;

    @JSONField(serialize = false, deserialize = false)
    @Column(name = "LAST_ACCESS_TOKEN")
    @Size(max = 80)
    private String  lastAccessToken;

    @Transient
    private String userNamePinyin; //
    // 用户的主机构，只有在数据字典中有效

    public void copyFromUserInfo(UserInfo other) {
        if (other.getIsValid() != null)
            this.isValid = other.getIsValid();
        if (other.getUserType() != null)
            this.userType = other.getUserType();
        if(other.getPrimaryUnit()!=null)
            this.primaryUnit=other.getPrimaryUnit();
        if (other.getLoginName() != null)
            this.loginName = other.getLoginName();
        if (other.getUserName() != null)
            this.userName = other.getUserName();
        if (other.getUserDesc() != null)
            this.userDesc = other.getUserDesc();
        if (other.getIdCardNo() != null)
            this.idCardNo = other.getIdCardNo();
        if (other.getRegEmail() != null)
            this.regEmail = other.getRegEmail();
        if (other.getUserTag() != null)
            this.userTag = other.getUserTag();
        if (other.getEnglishName() != null)
            this.englishName =other.getEnglishName();
        if (other.getUserOrder() != null)
            this.userOrder = other.getUserOrder();
        if (other.getRegCellPhone() != null)
            this.regCellPhone = other.getRegCellPhone();
    }

    public Long getUserOrder() {
        if (userOrder == null)
            return 1000l;
        return userOrder;
    }

    public JSONObject toJsonWithoutSensitive(){
        JSONObject jsonObject = (JSONObject)JSON.toJSON(this);
        for(String pm : new String[]{"userPin", "userPwd"}){
            jsonObject.remove(pm);
        }
        //"idCardNo","regCellPhone", "regEmail",
        String idCardNo = jsonObject.getString("idCardNo");
        if(StringUtils.isNotBlank(idCardNo)){
            jsonObject.put("idCardNo", DesensitizeOptUtils.idCardNum(idCardNo));
        }
        String regCellPhone = jsonObject.getString("regCellPhone");
        if(StringUtils.isNotBlank(regCellPhone)){
            jsonObject.put("regCellPhone", DesensitizeOptUtils.phone(
                    SecurityOptUtils.decodeSecurityString(regCellPhone)));
        }
        String regEmail = jsonObject.getString("regEmail");
        if(StringUtils.isNotBlank(regEmail)){
            jsonObject.put("regEmail", DesensitizeOptUtils.email(regEmail));
        }
        return jsonObject;
    }

}

