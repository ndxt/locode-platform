package net.locode.platform.framework.dictionary;

public abstract class ConstValueRepo {

    public static final String DATA_VALID_STATUS_TRUE = "T";
    public static final String DATA_VALID_STATUS_FALSE = "F";
    public static final String LOCAL_LANG_ZH_CN = "zh_CN";

    public static final String USER_TYPE_SELF_REGISTER = "R"; // 用户自行注册的，不可以更改用户信息
    public static final String USER_TYPE_ADMIN_CREATE = "M"; // 管理员创建的或者同步生成，可以更新用户信息, 不可以自行注销
    public static final String USER_TYPE_ANY = "A";// 虚拟类别，代表 R&M

    public static final String PSW_ENCRYPT_TYPE_SM3 = "SM3";
    public static final String PSW_ENCRYPT_TYPE_BCRYPT = "BCrypt";
    public static final String PSW_ENCRYPT_TYPE_SHA1_SALT = "Sha1_SALT"; //DEFAULT
    public static final String PSW_ENCRYPT_TYPE_SM3_SALT = "SM3_SALT";

    public static final String USER_LOGIN_DEFAULT_SOURCE = "web";
    /** 用户名密码 P */
    public static final String USER_LOGIN_TYPE_PWD = "P";
    /** 第三方账号登录 T */
    public static final String USER_LOGIN_TYPE_THIRD_APP = "T";
    /** 企业账号认证 E */
    public static final String USER_LOGIN_TYPE_ENTERPRISE = "E";
    /** 个人认证设备（可以是PC 或者 移动设备）登录 D */
    public static final String USER_LOGIN_TYPE_DEVICE = "D";
    /** USB-KEY登录 K */
    public static final String USER_LOGIN_TYPE_USB_KEY = "K";
    /** 生物认证  B */
    public static final String USER_LOGIN_TYPE_BIOLOGICAL = "B";
    /** 自动登录 A */
    public static final String USER_LOGIN_TYPE_AUTO_LOGIN= "A";

    //用户绑定信息(F_USER_BIND_INFO)的 infoType 取值
    public static final String USER_BIND_INFO_TYPE_USB_KEY = "UK"; // USBKey

    //租户用户目录(F_TENANT_USER_DIRECTORY)的 directoryType 取值
    public static final String DIRECTORY_TYPE_LDAP = "LDAP";
    public static final String DIRECTORY_TYPE_CAS = "CAS";   // CAS 单点登录（P4 打样）
    public static final String DIRECTORY_TYPE_OIDC = "OIDC"; // OIDC（P5）
    public static final String DIRECTORY_TYPE_SAML2 = "SAML2"; // SAML 2.0（后续）

    public static final String AJAX_CHECK_CAPTCHA_RESULT = "ajaxCheckCaptchaResult";
    public static final String SESSION_ID_TOKEN     = "x-auth-token";
    public static final String SecurityContextTokenName = "accessToken";
    public static final String REQUEST_LOCAL_LANG = "__local_lang";

    public static final String LOCODE_APPLICATION_ID = "locode";
    //系统管理员、系统维护相关业务的租户为 system；称为系统租户代码
    public static final String SYSTEM_TENANT_TOP_UNIT = "system";
    public static final String ANY_TENANT_TOP_UNIT = "any";

    //机构类型数据字典
    public static final String DATA_CATALOG_UNIT_TYPE = "UnitType";
    //在多租户系统中机构类型数据字典为 租户代码+这个后缀
    public static final String DATA_CATALOG_UNIT_TYPE_SUFFIX = "-DT";
    //用户职务数据字典
    public static final String DATA_CATALOG_RANK = "RankType";
    //在多租户系统中用户职务数据字典为 租户代码+这个后缀
    public static final String DATA_CATALOG_RANK_SUFFIX = "-RT";
    //用户岗位数据字典
    public static final String DATA_CATALOG_STATION = "StationType";
    //在多租户系统中用户岗位数据字典为 租户代码+这个后缀
    public static final String DATA_CATALOG_STATION_SUFFIX = "-ST";
    //用户职级字典
    public static final String DATA_CATALOG_POSTRANK = "PostRank";
    //在多租户系统中用户职级字典为 租户代码+这个后缀
    public static final String DATA_CATALOG_POSTRANK_SUFFIX = "-PR";
    //用户职级字典
    public static final String DATA_CATALOG_REL_TYPE = "RelType";
    //在多租户系统中用户职级字典为 租户代码+这个后缀
    public static final String DATA_CATALOG_REL_TYPE_SUFFIX = "-RL";

    public static final String ROLE_CODE_ANONYMOUS = "anonymous"; // 匿名
    public static final String ROLE_CODE_LOGGED_IN = "logged"; // 只要登录
    public static final String ROLE_CODE_PUBLIC = "public"; // 当前租户下的登录用户
    public static final String ROLE_CODE_FORBIDDEN = "forbidden";

    public static final String GROUP_ROLE_TENANT_OWNER = "tenantOwner"; //租户拥有者
    public static final String GROUP_ROLE_TENANT_ADMIN = "tenantAdmin"; //租户管理员
    public static final String GROUP_ROLE_ORGANIZE_ADMIN = "orgAdmin"; //组织管理员
    public static final String GROUP_ROLE_RESOURCE_ADMIN = "resourceAdmin"; //资源管理员

    public static final String GROUP_ROLE_TENANT_MEMBER = "tenantMember"; //普通成员

    public static final String GROUP_ROLE_PROJECT_MANAGER = "manager";//项目管理员
    public static final String GROUP_ROLE_PROJECT_DEVELOP = "developer"; //项目开发人员

    public static final String GROUP_ROLE_PROJECT_MEMBER = "projectMember"; //普通成员
    public static final String GROUP_ROLE_LOGGED_IN_USER = "logged"; //已登录用户
    public static final String GROUP_ROLE_ANONYMOUS = "anonymous";
    public static final String GROUP_ROLE_ANY_TEAM_MEMBER = "anyTeam"; //普通成员

    public static final String WORKFLOW_INST_ID_FIELD = "FLOW_INST_ID";
    public static final String WORKFLOW_INST_ID_PROP = "flowInstId";
    public static final String WORKFLOW_NODE_INST_ID_FIELD = "NODE_INST_ID";
    public static final String WORKFLOW_NODE_INST_ID_PROP = "nodeInstId";
}

