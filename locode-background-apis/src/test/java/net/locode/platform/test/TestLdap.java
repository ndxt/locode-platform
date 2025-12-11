package net.locode.platform.test;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.*;
import com.centit.support.common.ObjectException;
import com.centit.support.compiler.Pretreatment;
import com.centit.support.json.JSONOpt;
import com.centit.support.security.SecurityOptUtils;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.po.*;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import javax.naming.Context;
import javax.naming.NamingEnumeration;
import javax.naming.NamingException;
import javax.naming.directory.Attribute;
import javax.naming.directory.Attributes;
import javax.naming.directory.SearchControls;
import javax.naming.directory.SearchResult;
import javax.naming.ldap.InitialLdapContext;
import javax.naming.ldap.LdapContext;
import java.util.Date;
import java.util.HashMap;
import java.util.Map;
import java.util.Properties;

public  class TestLdap {
    private static final Logger logger = LoggerFactory.getLogger(TestLdap.class);
    private  static void setUserFieldValue(UserInfo userInfo, Map<String, String> userMap) {
        for (Map.Entry<String, String> ent : userMap.entrySet()) {
            String fieldKey = ent.getKey();
            if (StringUtils.equalsAny(fieldKey,"loginName", "userWord")) continue;
            if ("emailId".equals(fieldKey)) {
                String regEmail = ent.getValue();
                userInfo.setEmailId(regEmail);
                continue;
            }
            if ("phoneNumber".equals(fieldKey)) {
                String regCellPhone = ent.getValue();
                userInfo.setPhoneNumber(regCellPhone);
                continue;
            }
            if ("userStatus".equals(fieldKey)) {
                boolean isDisable = StringUtils.equalsAny(ent.getValue(),
                        "F", "false", "514", "546", "66050", "66080", "66082");
                userInfo.setUserSex(isDisable ? "F" : "T");
                continue;
            }
            ReflectionOpt.setFieldValue(userInfo, fieldKey, ent.getValue(), String.class);
        }
    }

    public  static int synchroniseUserDirectory(TenantUserDirectory directory) {
        if(directory == null || StringUtils.isBlank(directory.getDirectoryUrl()) ){
            return -2;
        }
        String topUnit = directory.getTopUnit();
        Date now = DatetimeOpt.currentUtilDate();
        LdapContext ctx = null;
        try {
            ctx = createAdminLdapContext(directory);
            Map<String, UnitInfo> allUnits = synchroniseUnits(ctx, directory, topUnit, now);
            synchroniseUsers(ctx, directory, topUnit, now, allUnits);
            return 0;
        } catch (NamingException e) {
            logger.error("同步LDAP用户目录失败: {}", e.getMessage(), e);
            return -1;
        } finally {
            closeLdapContext(ctx);
        }
    }

    private static Map<String, UnitInfo> synchroniseUnits(LdapContext ctx, TenantUserDirectory directory,
                                                   String topUnit, Date now) throws NamingException {
        JSONObject searchParams = directory.getExtProps();
        String unitSearchBase = StringBaseOpt.castObjectToString(searchParams.getString("unitSearchBase"),
                "CN=Users,DC=com");
        String unitSearchFilter = StringBaseOpt.castObjectToString(searchParams.getString("unitSearchFilter"),
                "(objectCategory=group)");

        Map<String, Object> unitFields = CollectionsOpt.objectToMap(searchParams.get("unitFieldMap"));
        String[] unitFieldNames = extractFieldNames(unitFields);

        Map<String, UnitInfo> allUnits = new HashMap<>();
        SearchControls searchCtls = new SearchControls();
        searchCtls.setSearchScope(SearchControls.SUBTREE_SCOPE);
        searchCtls.setReturningAttributes(unitFieldNames);

        NamingEnumeration<SearchResult> answer = ctx.search(unitSearchBase, unitSearchFilter, searchCtls);
        while (answer.hasMoreElements()) {
            SearchResult sr = answer.next();
            Attributes attrs = sr.getAttributes();
            Map<String, String> unitMap = fetchAttributeMap(attrs, unitFields);
            if(StringUtils.isBlank(unitMap.get("unitName")) || StringUtils.isBlank(unitMap.get("unitWord"))){
                continue;
            }
            UnitInfo unitInfo = saveOrUpdateUnit(unitMap, topUnit, now);
            allUnits.put(unitMap.get("unitWord"), unitInfo);
        }
        return allUnits;
    }

    private static void synchroniseUsers(LdapContext ctx, TenantUserDirectory directory, String topUnit,
                                  Date now, Map<String, UnitInfo> allUnits) throws NamingException {
        JSONObject searchParams = directory.getExtProps();
        String userSearchBase = StringBaseOpt.castObjectToString(searchParams.getString("userSearchBase"),
                "CN=Users,DC=com");
        String userSearchFilter = StringBaseOpt.castObjectToString(searchParams.getString("userSearchFilter"),
                "(&(objectCategory=person)(objectClass=user))");
        String userUnitField = StringBaseOpt.castObjectToString(searchParams.getString("userUnitField"),
                "memberOf");

        Map<String, Object> userFields = CollectionsOpt.objectToMap(searchParams.get("userFieldMap"));
        String[] userFieldNames = extractFieldNames(userFields);

        SearchControls searchCtls = new SearchControls();
        searchCtls.setSearchScope(SearchControls.SUBTREE_SCOPE);
        searchCtls.setReturningAttributes(userFieldNames);

        NamingEnumeration<SearchResult> answer = ctx.search(userSearchBase, userSearchFilter, searchCtls);
        while (answer.hasMoreElements()) {
            SearchResult sr = answer.next();
            Attributes attrs = sr.getAttributes();

            Map<String, String> userMap = fetchAttributeMap(attrs, userFields);
            if (StringUtils.isBlank(userMap.get("userName")) ||
                    StringUtils.isBlank(userMap.get("loginName")) ) {
                continue;
            }

            UserInfo userInfo = saveOrUpdateUser(directory, userMap, now);

            if (BooleanBaseOpt.ONE_CHAR_TRUE.equals(userInfo.getUserStatus())) {
                if (userInfo.getCreateTime().equals(now) && StringUtils.isNotBlank(directory.getDefaultUserRole())) {
                    UserRole role = new UserRole(userInfo.getUserCode(), directory.getDefaultUserRole(), topUnit);
                    role.setCreateTime(now);
                    role.setChangeDesc("LDAP同步时默认设置。");
                }

                synchroniseUserUnits(attrs, userUnitField, userInfo, topUnit, now, directory, allUnits);
            }
        }
    }

    private  static UnitInfo saveOrUpdateUnit(Map<String, String> unitMap, String topUnit, Date now) {
        UnitInfo unitInfo = new UnitInfo();
        unitInfo.setUnitStatus(BooleanBaseOpt.ONE_CHAR_TRUE);
        unitInfo.setUnitType("A");
        for(Map.Entry<String, String> ent : unitMap.entrySet()){
            ReflectionOpt.setFieldValue(unitInfo, ent.getKey(), ent.getValue(), String.class);
        }
        unitInfo.setTopUnit(topUnit);
        unitInfo.setCreateTime(now);
        unitInfo.setUnitPath("/" + unitInfo.getUnitCode());
        System.out.println(JSON.toJSONString(unitInfo));
        return unitInfo;
    }

    private  static UserInfo createUser(TenantUserDirectory directory, Map<String, String> ldapUserInfo, Date now) {
        UserInfo userInfo = new UserInfo();
        userInfo.setUserStatus(BooleanBaseOpt.ONE_CHAR_TRUE);
        String loginName = ldapUserInfo.get("loginName");
        userInfo.setLoginName(loginName);
        userInfo.setCreateTime(now);
        userInfo.setUserType(ConstValueRepo.USER_TYPE_ADMIN_CREATE);
        userInfo.setUserWord(directory.getTopUnit() + ":" + ldapUserInfo.get("loginName"));
        return userInfo;
    }

    private  static UserInfo saveOrUpdateUser(TenantUserDirectory directory, Map<String, String> userMap, Date now) {
        UserInfo userInfo  = createUser(directory, userMap,  now);
        setUserFieldValue(userInfo, userMap);
        userInfo.setLastUpdateTime(now);
        System.out.println(JSON.toJSONString(userInfo));
        return userInfo;
    }

    private  static void synchroniseUserUnits(Attributes attrs, String userUnitField, UserInfo userInfo,
                                      String topUnit, Date now, TenantUserDirectory directory,
                                      Map<String, UnitInfo> allUnits) throws NamingException {
        Attribute members = attrs.get(userUnitField);
        if (members != null) {
            NamingEnumeration<?> ms = members.getAll();
            while (ms.hasMoreElements()) {
                Object member = ms.next();
                String groupName = StringBaseOpt.objectToString(member);
                UnitInfo unit = allUnits.get(groupName);
                if (unit != null && BooleanBaseOpt.ONE_CHAR_TRUE.equals(unit.getUnitStatus())) {
                        UserUnit userUnit = new UserUnit();
                        userUnit.setUserUnitId(UuidOpt.getUuidAsString());
                        userUnit.setUnitCode(unit.getUnitCode());
                        userUnit.setUserCode(userInfo.getUserCode());
                        userUnit.setLastUpdateTime(now);
                        userUnit.setRelType("F");
                        userUnit.setUserRank(directory.getDefaultRank());
                        userUnit.setUserStation(directory.getDefaultStation());
                }
            }
        }
    }

    private  static String[] extractFieldNames(Map<String, Object> fieldMap) {
        String[] fieldNames = new String[fieldMap.size()];
        int i = 0;
        for(Object obj : fieldMap.values()){
            fieldNames[i++] = StringBaseOpt.castObjectToString(obj);
        }
        return fieldNames;
    }

    private  static LdapContext createAdminLdapContext(TenantUserDirectory directory) throws NamingException {
        String adminUserURI = buildUserURI(directory, directory.getUserName());
        Properties env = getProperties(directory, directory.fetchUserPassword(), adminUserURI);
        return new InitialLdapContext(env, null);
    }

    private  static String buildUserURI(TenantUserDirectory directory, String loginName) {
        JSONObject searchParams = directory.getExtProps();
        String userURIFormat = searchParams.getString("userURIFormat");
        if(StringUtils.isBlank(userURIFormat)){
            userURIFormat = "{loginName}";
        }
        return Pretreatment.mapTemplateString(userURIFormat,
                CollectionsOpt.createHashMap("loginName", loginName, "topUnit", directory.getTopUnit()));
    }

    private  static void closeLdapContext(LdapContext ctx) {
        if (ctx != null) {
            try {
                ctx.close();
            } catch (Exception e) {
                logger.error("关闭LDAP连接失败: {}", e.getMessage());
            }
        }
    }

    public  static String getAttributeString(Attribute attr){
        if(attr==null) {
            return null;
        }
        try {
            return StringBaseOpt.objectToString(attr.get());
        } catch (NamingException e) {
            logger.error(e.getMessage(), e);
            return null;
        }
    }

    private  static Map<String, String> fetchAttributeMap(Attributes attr, Map<String, Object> fieldMap){
        Map<String, String> valueMap = new HashMap<>(fieldMap.size()+1);
        for(Map.Entry<String, Object> ent : fieldMap.entrySet()){
            valueMap.put(ent.getKey(),
                    getAttributeString(attr.get(StringBaseOpt.castObjectToString(ent.getValue()))));
        }
        return valueMap ;
    }


    public  static UserInfo enterpriseLogin( TenantUserDirectory directory, LoginDto loginInfo) {
        if(directory == null || StringUtils.isBlank(directory.getDirectoryUrl())){
            throw new ObjectException(ResponseData.ERROR_USER_NOTFOUND, "用户目录不存在！");
        }

        boolean authenticated = authenticateUserByLdap(directory, loginInfo.getUsername(), loginInfo.getPassword());
        if(!authenticated){
            throw new ObjectException(ResponseData.ERROR_USER_LOGIN_ERROR, "用户名和密码不匹配！");
        }

        String topUnit = directory.getTopUnit();
        Date now = DatetimeOpt.currentUtilDate();

        Map<String, String> ldapUserInfo = fetchUserLdapInfoByAdmin(directory, loginInfo.getUsername());
        if(ldapUserInfo == null || StringUtils.isBlank(ldapUserInfo.get("loginName"))){
            throw new ObjectException(ResponseData.ERROR_USER_NOTFOUND, "无法从LDAP获取用户信息！");
        }
        UserInfo userInfo = createUserFromLdap(directory, ldapUserInfo, topUnit, now);
        LoginInfo logInfo = createLoginInfo(loginInfo, userInfo, topUnit);
        //SessionDataUtils.setSessionUser(request, userInfo);
        //SessionDataUtils.setSessionLoginInfo(request, logInfo);
        System.out.println(JSON.toJSONString(userInfo));
        System.out.println(JSON.toJSONString(logInfo));
        return userInfo;
    }

    private  static boolean authenticateUserByLdap(TenantUserDirectory directory, String loginName, String password) {
        String userURI = buildUserURI(directory, loginName);
        final Properties userEnv = getProperties(directory, password, userURI);
        LdapContext userCtx = null;
        try {
            userCtx = new InitialLdapContext(userEnv, null);
            return true;
        } catch (Exception e) {
            logger.error("LDAP用户认证失败 [{}]: {}", loginName, e.getMessage());
            return false;
        } finally {
            closeLdapContext(userCtx);
        }
    }

    private  static Map<String, String> fetchUserLdapInfoByAdmin(TenantUserDirectory directory, String loginName) {
        LdapContext ctx = null;
        try {
            ctx = createAdminLdapContext(directory);
            JSONObject searchParams = directory.getExtProps();
            String userSearchBase = StringBaseOpt.castObjectToString(searchParams.getString("userSearchBase"),
                    "CN=Users,DC=com");
            String userSearchFilter = StringBaseOpt.castObjectToString(searchParams.getString("userSearchFilter"),
                    "(&(objectCategory=person)(objectClass=user))");
            String userUnitField = StringBaseOpt.castObjectToString(searchParams.getString("userUnitField"),
                    "memberOf");

            Map<String, Object> userFields = CollectionsOpt.objectToMap(searchParams.get("userFieldMap"));
            String[] userFieldNames = extractFieldNames(userFields);
            String[] allFieldNames = new String[userFieldNames.length + 1];
            System.arraycopy(userFieldNames, 0, allFieldNames, 0, userFieldNames.length);
            allFieldNames[userFieldNames.length] = userUnitField;
            SearchControls searchCtls = new SearchControls();
            searchCtls.setSearchScope(SearchControls.SUBTREE_SCOPE);
            searchCtls.setReturningAttributes(allFieldNames);
            String searchFilterWithLogin = "(&" + userSearchFilter + "(sAMAccountName=" + loginName + "))";
            NamingEnumeration<SearchResult> answer = ctx.search(userSearchBase, searchFilterWithLogin, searchCtls);
            if (answer.hasMoreElements()) {
                SearchResult sr = answer.next();
                Attributes attr = sr.getAttributes();
                Map<String, String> userFieldMap = fetchAttributeMap(attr, userFields);

                Attribute members = attr.get(userUnitField);
                StringBuilder memberOf = new StringBuilder();
                if (members != null) {
                    NamingEnumeration<?> ms = members.getAll();
                    while (ms.hasMoreElements()) {
                        Object member = ms.next();
                        String groupName = StringBaseOpt.objectToString(member);
                        memberOf.append(groupName).append(";");
                    }
                }
                userFieldMap.put("memberOf", memberOf.toString());
                return userFieldMap;
            }
        } catch (Exception e) {
            logger.error("使用管理员账号获取LDAP用户信息失败 [{}]: {}", loginName, e.getMessage());
            return null;
        } finally {
            closeLdapContext(ctx);
        }
        return null;
    }

    private  static UserInfo createUserFromLdap(TenantUserDirectory directory, Map<String, String> ldapUserInfo,
                                        String topUnit, Date now) {
        if(StringUtils.isBlank(ldapUserInfo.get("userName")) ||
                StringUtils.isBlank(ldapUserInfo.get("loginName"))){
            throw new ObjectException(ResponseData.ERROR_USER_NOTFOUND,
                    "LDAP用户信息不完整，缺少必要字段（userName或loginName）！");
        }
        UserInfo userInfo = createUser(directory, ldapUserInfo, now);
        setUserFieldValue(userInfo, ldapUserInfo);
        userInfo.setLastUpdateTime(now);
        System.out.println(JSON.toJSONString(userInfo));
        if(StringUtils.isNotBlank(directory.getDefaultUserRole())) {
            UserRole role = new UserRole(userInfo.getUserCode(), directory.getDefaultUserRole(), topUnit);
            role.setCreateTime(now);
            role.setChangeDesc("LDAP登录时自动创建。");
            System.out.println(JSON.toJSONString(role));
        }

        if(StringUtils.isNotBlank(ldapUserInfo.get("memberOf"))) {
            String[] unitWords = ldapUserInfo.get("memberOf").split(";");
            int relIndex = 0;
            for(String groupName : unitWords) {
                if(StringUtils.isBlank(groupName)) {
                    continue;
                }
                UserUnit userUnit = new UserUnit();
                userUnit.setUserUnitId(UuidOpt.getUuidAsString());
                userUnit.setUnitCode(groupName);
                userUnit.setUserCode(userInfo.getUserCode());
                userUnit.setLastUpdateTime(now);
                userUnit.setRelType(relIndex == 0 ? "T" : "F");
                userUnit.setUserRank(directory.getDefaultRank());
                userUnit.setUserStation(directory.getDefaultStation());
                System.out.println(JSON.toJSONString(userUnit));
                relIndex++;
            }
        }

        return userInfo;
    }

    private  static LoginInfo createLoginInfo(LoginDto loginDto, UserInfo userInfo, String topUnit) {
        LoginInfo logInfo = new LoginInfo();
        logInfo.setUserCode(userInfo.getUserCode());
        logInfo.setLoginSource(StringUtils.isBlank(loginDto.getLoginSource()) ?
                ConstValueRepo.USER_LOGIN_DEFAULT_SOURCE : loginDto.getLoginSource());
        logInfo.setLoginType(ConstValueRepo.USER_LOGIN_TYPE_ENTERPRISE);
        logInfo.setAuthLevel(1);
        //logInfo.setAccessToken(request.getSession().getId());
        logInfo.setApplicationId(loginDto.getApplicationId());
        logInfo.setTopUnit(topUnit);
        //logInfo.setLoginIp(WebOptUtils.getRequestAddr(request));
        logInfo.setAutoLogin(loginDto.getAutoLogin());
        return logInfo;
    }

    private  static Properties getProperties(TenantUserDirectory directory, String password, String userURI) {
        Properties env = new Properties();
        env.put(Context.INITIAL_CONTEXT_FACTORY, "com.sun.jndi.ldap.LdapCtxFactory");
        env.put(Context.SECURITY_AUTHENTICATION, "simple");
        env.put(Context.SECURITY_PRINCIPAL, userURI);
        env.put(Context.SECURITY_CREDENTIALS, password);
        env.put(Context.PROVIDER_URL, directory.getDirectoryUrl());
        return env;
    }

    public static void main(String[] args) {
        JSONOpt.fastjsonGlobalConfig();
        TenantUserDirectory directory = new TenantUserDirectory();
        directory.setTopUnit("centit");
        directory.setDirectoryUrl("LDAP://192.168.128.5:389");
        directory.setUserName("accountcentit");
        directory.setUserPwd(SecurityOptUtils.decodeSecurityString("cipher:py0HcYKZIkjd8AergvlE65oD4q27dMoqgOiXjj6M7Yw="));
        directory.setExtProps(JSONObject.parseObject("{ " +
                " userSearchBase : \"CN=Users,DC=centit,DC=com\", "+
                " userSearchFilter : \"(&(objectCategory=person)(objectClass=user))\", "+
                " unitSearchBase : \"CN=Users,DC=centit,DC=com\", "+
                " unitSearchFilter : \"(objectCategory=group)\", "+
                " userUnitField : \"memberOf\", "+
                " userFieldMap : { "+
                " userName : \"displayName\", "+
                " loginName : \"sAMAccountName\", "+
                " emailId : \"mail\", "+
                " phoneNumber : \"mobilePhone\", "+
                " userDesc : \"description\", " +
                " userStatus : \"userAccountControl\" "+
                " }, "+
                " unitFieldMap : { "+
                " unitWord : \"distinguishedName\", "+
                " unitName : \"name\", "+
                " unitDesc : \"description\" "+
                " }, "+
                //" userURIFormat : \"distinguishedName=CN={name},CN=Users,DC=centit,DC=com\" "+
                " userURIFormat : \"{loginName}@centit.com\" "+
                "}"));
        LoginDto loginDto = new LoginDto();
        loginDto.setLoginSource("192.168.128.1");
        loginDto.setApplicationId("app_1");
        loginDto.setAutoLogin(true);
        loginDto.setUsername("codefan");
        loginDto.setPassword("***********");
        loginDto.setTopUnit("centit");
        //TestLdap.enterpriseLogin(directory, loginDto);
        TestLdap.synchroniseUserDirectory(directory);
        System.out.println("done!");
    }

}
