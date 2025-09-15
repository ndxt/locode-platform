package net.locode.platform.framework.module;

import com.alibaba.fastjson2.annotation.JSONField;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import com.centit.support.security.DesensitizeOptUtils;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;
import org.apache.commons.lang3.StringUtils;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "USER_INFO")
@Schema(name = "系统用户信息对象", description = "系统用户信息对象 UserInfo")
public class UserInfo implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    /**
     * 用户代码
     */
    @Id
    @Column(name = "USER_CODE")
    @ValueGenerator(strategy = GeneratorType.UUID22)
    @Schema(description = "用户代码", name = "userCode")
    private String userCode;
    /**
     * 用户昵称
     */
    @Column(name = "USER_NAME")
    @Schema(description = "用户昵称，显示名称", name = "userName")
    private String userName;
    /**
     * 登录名
     */
    @Column(name = "LOGIN_NAME")
    @Schema(description = "登录名", name = "loginName")
    private String loginName;

    /**
     * 用户密码
     */
    @Column(name = "USER_PIN")
    @Schema(description = "用户密码", name = "userPin")
    @JSONField(serialize = false, deserialize = false)
    private String userPin;

    /**
     * 用户类型： U 普通用户 M 后台管理人员 O 运营人员 P 业务专家
     * 两个虚拟类型 A 所有人员 V VIP 是普通用户在 VIP有效期内
     */
    @Column(name = "USER_TYPE")
    @Schema(description = "用户类型： U 普通用户 M 后台管理人员 O 运营人员 P 业务专家",
            title = "用户类型")
    private String userType;

    @Column(name = "PHONE_NUMBER")
    @Schema(title = "注册手机号")
    private String phoneNumber;

    @Column(name = "USER_STATUS")
    @Schema(title = "用户状态")
    private String userStatus;

    /**
     * 用户VIP有效期
     */
    @Column(name = "user_sex")
    @Schema(title = "性别")
    private String userSex;

    @Column(name = "AVATAR_IMAGE")
    @Schema(title = "用户头像")
    private String avatarImage;

    @Column(name = "USER_BIRTHDAY")
    @Schema(title = "生日")
    private Date userBirthday;

    @Column(name = "VIP_PERIOD_DATE")
    @Schema(title = "VIP有效期")
    //@JSONField(serialize = false, deserialize = false)
    private Date vipPeriodDate;

    @Column(name = "QQ_NO")
    @Schema(title = "QQ")
    private String qqNo;

    @Column(name = "WECHAT_NO")
    @Schema(title = "微信")
    private String wechatNo;

    @Column(name = "GITHUB_ID")
    @Schema(title = "github")
    private String githubId;

    @Column(name = "EMAIL_NO")
    @Schema(title = "email")
    private String emailNo;

    @Column(name = "USER_INTEGRAL")
    @Schema(title = "积分")
    private Integer userIntegral;

    @Column(name = "USER_GRADE")
    @Schema(title = "等级")
    private Integer userGrade;

    @Column(name = "INNER_DESC")
    @Schema(title = "内部备注")
    private String innerDesc;
    /**
     * 用户的注册日期
     */
    @Column(name = "CREATE_TIME")
    @Schema(description = "用户的注册日期")
    @ValueGenerator(strategy= GeneratorType.FUNCTION, value = "today()")
    @OrderBy("DESC")
    private Date createTime;

    @Column(name = "LAST_ACCESS_TOKEN")
    private String lastAccessToken;

    public void desensitize(){
        this.phoneNumber = DesensitizeOptUtils.phone(this.phoneNumber);
        this.emailNo = DesensitizeOptUtils.email(this.emailNo);
        this.innerDesc = null;
    }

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
        if(userInfo.getQqNo()!=null){
            this.setQqNo(userInfo.getQqNo());
        }
        if(userInfo.getGithubId()!=null){
            this.setGithubId(userInfo.getGithubId());
        }
        if(userInfo.getWechatNo()!=null){
            this.setWechatNo(userInfo.getWechatNo());
        }
        if(userInfo.getAvatarImage()!=null){
            this.setAvatarImage(userInfo.getAvatarImage());
        }
    }
}
