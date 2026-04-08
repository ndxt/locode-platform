package net.locode.platform.system.po;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import com.centit.support.security.DesensitizeOptUtils;
import com.centit.support.security.SecurityOptUtils;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;
import org.apache.commons.lang3.StringUtils;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;
import java.util.List;

@Data
@Entity
@Table(name = "f_user_info")
@Schema(title = "用户信息表", description="用户信息 的描述")
public class UserInfo implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "user_code")
    @Schema(title = "用户id")
    @ValueGenerator(strategy = GeneratorType.RANDOM_ID, value = "7:U")
    private String userCode;

    @Column(name = "USER_NAME")
    @Schema(title = "用户姓名", description = "用户昵称")
    private String userName;

    @Column(name = "LOGIN_NAME")
    @Schema(title = "用户昵称用户登录名")
    private String loginName;

    @Column(name = "ENGLISH_NAME")
    @Schema(title = "英文名（外文名）")
    private String englishName;

    @Column(name = "USER_TYPE")
    @Schema(title = "用户类别：管理员创建用户账号 M，用户自行注册账号 R， 并且不能自定义")
    private String userType;

    @Column(name = "USER_STATUS")
    @Schema(title = "用户状态，F 禁用 T 正常")
    private String userStatus;

    @Column(name = "USER_PIN")
    @Schema(title = "用户密码")
    private String userPin;

    @Column(name = "user_sex")
    @Schema(title = "性别")
    private String userSex;

    @Column(name = "AVATAR_IMAGE")
    @Schema(title = "用户头像")
    private String avatarImage;

    @Column(name = "USER_BIRTHDAY")
    @Schema(title = "生日")
    private Date userBirthday;

    @Column(name = "PHONE_NUMBER")
    @Schema(title = "注册手机号")
    private String phoneNumber;

    @Column(name = "PWD_EXPIRED_TIME")
    @Schema(title = "密码有效期")
    private Date pwdExpiredTime;

    @Column(name = "email_id")
    @Schema(title = "email")
    private String emailId;

    @Column(name = "ID_CARD_NO")
    @Schema(title = "身份证")
    private String idCardNo;

    @Column(name = "USER_WORD")
    @Schema(title = "用户自定义编码")
    private String userWord;

    @Column(name = "USER_TAG")
    @Schema(title = "用户标签")
    private String userTag;

    @Column(name = "USER_ORDER")
    @Schema(title = "用户排序号")
    private Integer userOrder;

    @Column(name = "USER_DESC")
    @Schema(title = "描述")
    private String userDesc;

    @Column(name = "creator")
    @Schema(title = "创建人")
    private String creator;

    @Column(name = "CREATE_TIME")
    @Schema(title = "创建日期")
    private Date createTime;

    @Column(name = "last_updator")
    @Schema(title = "最后更新人")
    private String lastUpdator;

    @Column(name = "last_update_time")
    @Schema(title = "最后更新时间")
    private Date lastUpdateTime;


    public void copyNormalInfo(UserInfo userInfo){
        if(StringUtils.isNotBlank(userInfo.getUserSex())){
            this.setUserSex(userInfo.getUserSex());
        }
        if(StringUtils.isNotBlank(userInfo.getUserName())){
            this.setUserName(userInfo.getUserName());
        }
        if(userInfo.getUserBirthday()!=null){
            this.setUserBirthday(userInfo.getUserBirthday());
        }
        if(userInfo.getIdCardNo()!=null){
            this.setIdCardNo(userInfo.getIdCardNo());
        }
        if(userInfo.getAvatarImage()!=null){
            this.setAvatarImage(userInfo.getAvatarImage());
        }
    }

    public void copyNotNullProperties(UserInfo other) {
        if (other.getUserCode() != null)
            this.userCode = other.getUserCode();
        if (other.getUserStatus() != null)
            this.userStatus = other.getUserStatus();
        if (other.getUserType() != null)
            this.userType = other.getUserType();
        if (other.getLoginName() != null)
            this.loginName = other.getLoginName();
        if (other.getUserName() != null)
            this.userName = other.getUserName();
        if (other.getUserDesc() != null)
            this.userDesc = other.getUserDesc();
        if (other.getIdCardNo() != null)
            this.idCardNo = other.getIdCardNo();
        if (other.getEmailId() != null)
            this.emailId = other.getEmailId();
        if (other.getUserTag() != null)
            this.userTag = other.getUserTag();
        if (other.getUserWord() != null)
            this.userWord = other.getUserWord();
        if (other.getEnglishName() != null)
            this.englishName =other.getEnglishName();
        if (other.getUserOrder() != null)
            this.userOrder = other.getUserOrder();
        if (other.getPhoneNumber() != null)
            this.phoneNumber = other.getPhoneNumber();
        if (other.getUserSex() != null)
            this.userSex = other.getUserSex();
        if (other.getUserPin() != null)
            this.userPin = other.getUserPin();
        if (other.getPwdExpiredTime() != null)
            this.pwdExpiredTime = other.getPwdExpiredTime();
        if (other.getAvatarImage() != null)
            this.avatarImage = other.getAvatarImage();
        if (other.getUserBirthday() != null)
            this.userBirthday = other.getUserBirthday();
    }

    public Integer getUserOrder() {
        if (userOrder == null)
            return 1000;
        return userOrder;
    }

    public JSONObject toJsonWithoutSensitive(){
        JSONObject jsonObject = (JSONObject) JSON.toJSON(this);
        jsonObject.remove("userPin");
        //"idCardNo","regCellPhone", "regEmail",
        String idCardNo = jsonObject.getString("idCardNo");
        if(StringUtils.isNotBlank(idCardNo)){
            jsonObject.put("idCardNo", DesensitizeOptUtils.idCardNum(idCardNo));
        }
        String regCellPhone = jsonObject.getString("phoneNumber");
        if(StringUtils.isNotBlank(regCellPhone)){
            jsonObject.put("phoneNumber", DesensitizeOptUtils.phone(
                    SecurityOptUtils.decodeSecurityString(regCellPhone)));
        }
        String regEmail = jsonObject.getString("emailId");
        if(StringUtils.isNotBlank(regEmail)){
            jsonObject.put("emailId", DesensitizeOptUtils.email(regEmail));
        }
        return jsonObject;
    }

    public static JSONArray toJsonArrayWithoutSensitive(List<UserInfo> userInfoList){
        JSONArray jsonArray = new JSONArray();
        if(userInfoList==null||userInfoList.isEmpty())
            return jsonArray;
        for(UserInfo userInfo : userInfoList){
            jsonArray.add(userInfo.toJsonWithoutSensitive());
        }
        return jsonArray;
    }

}

