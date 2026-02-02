package net.locode.platform.resource.po;

import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.annotation.JSONField;
import com.centit.support.database.metadata.IDatabaseInfo;
import com.centit.support.database.orm.GeneratorCondition;
import com.centit.support.database.orm.GeneratorTime;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import com.centit.support.security.SecurityOptUtils;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;
import org.apache.commons.lang3.StringUtils;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "f_resource_info")
@Schema(title = "数据库信息表")
public class ResourceInfo implements IDatabaseInfo, Serializable {

    public static final String DATABASE="D";
    public static final String MONGO_DB="M";
    public static final String REDIS="R";
    public static final String ES="E";
    public static final String KAFKA="K";
    public static final String RABBIT_MQ="B";
    public static final String HTTP="H";

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "resource_id")
    @Schema(title = "资源代码")
    @ValueGenerator(strategy = GeneratorType.UUID22, occasion = GeneratorTime.NEW)
    private String resourceId;

    @Column(name = "resource_name")
    @Schema(title = "资源名称")
    private String resourceName;

    @Column(name = "top_unit")
    @Schema(title = "所属租户", description = "所属租户")
    private String topUnit;

    @Column(name = "resource_type")
    @Schema(title = "资源类别")
    private String resourceType;

    @Column(name = "resource_url")
    @Schema(title = "资源标识")
    private String resourceUrl;

    @Column(name = "username")
    @Schema(title = "用户名")
    private String username;

    @Column(name = "password")
    @Schema(title = "密码", description = "加密")
    private String password;

    @Column(name = "EXT_PROPS")
    @Schema(title = "扩展属性")
    private JSONObject extProps;

    @Column(name = "resource_desc")
    @Schema(title = "资源描述")
    private String resourceDesc;

    @Column(name = "create_time")
    @Schema(title = "创建时间")
    private Date createTime;

    @Column(name = "creator")
    @Schema(title = "创建人")
    private String creator;


    @Override
    public int hashCode() {
        int result = 17;
        result = 37 * result +
            (this.resourceUrl == null ? 0 : this.resourceUrl.hashCode());
        result = 37 * result +
            (this.resourceId == null ? 0 : this.resourceId.hashCode());
        result = 37 * result +
            (this.username == null ? 0 : this.username.hashCode());
        result = 37 * result +
            (this.password == null ? 0 : this.password.hashCode());
        return result;
    }

    @Override
    public boolean equals(Object obj) {
        if (this == obj)
            return true;
        if (obj == null)
            return false;
        if(obj instanceof ResourceInfo o){
            return StringUtils.equals(this.resourceUrl, o.resourceUrl) &&
                StringUtils.equals(this.resourceId, o.resourceId) &&
                StringUtils.equals(this.username, o.username) &&
                StringUtils.equals(this.password, o.password);
        }
        return false;
    }

    @Override
    @Schema(hidden = true)
    @Transient
    @JSONField(serialize = false)
    public String getDatabaseCode() {
        return this.resourceId;
    }

    @Override
    @Schema(hidden = true)
    @Transient
    @JSONField(serialize = false)
    public String getDatabaseName() {
        return this.resourceName;
    }

    @Override
    @Schema(hidden = true)
    @Transient
    @JSONField(serialize = false)
    public String getDatabaseUrl() {
        return this.resourceUrl;
    }

    @Override
    @Schema(hidden = true)
    @Transient
    @JSONField(serialize = false)
    public String getDatabaseDesc() {
        return this.resourceDesc;
    }

    @Override
    @Schema(hidden = true)
    @Transient
    @JSONField(serialize = false)
    public String getClearPassword() {
        return SecurityOptUtils.decodeSecurityString(this.password);
    }
}
