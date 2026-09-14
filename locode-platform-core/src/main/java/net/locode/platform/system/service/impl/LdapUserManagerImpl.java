package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.*;
import com.centit.support.common.ObjectException;
import com.centit.support.compiler.Pretreatment;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataManager;
import net.locode.platform.system.auth.LdapAuthenticationMethod;
import net.locode.platform.system.dao.*;
import net.locode.platform.system.dto.LoginContext;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.po.*;
import net.locode.platform.system.service.LdapUserManager;
import net.locode.platform.system.utils.LoginSessionHelper;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.apache.commons.lang3.tuple.Pair;
import org.jetbrains.annotations.NotNull;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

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

@Service
@Transactional
public class LdapUserManagerImpl implements LdapUserManager {
    private static final Logger logger = LoggerFactory.getLogger(LdapUserManagerImpl.class);
    private static final String LDAP_CONNECT_TIMEOUT = "com.sun.jndi.ldap.connect.timeout";
    private static final String LDAP_READ_TIMEOUT = "com.sun.jndi.ldap.read.timeout";
    private static final String LDAP_TIMEOUT_MILLIS = "5000";
    @Autowired
    private TenantUserDirectoryDao tenantUserDirectoryDao;

    @Autowired
    private UserInfoDao userInfoDao;

    @Autowired
    private UnitInfoDao unitInfoDao;

    @Autowired
    private UserUnitDao userUnitDao;

    @Autowired
    private UserRoleDao userRoleDao;

    @Autowired
    private LoginInfoDao loginInfoDao;

    @Autowired
    private SessionDataManager sessionDataManager;

    private void setUserFieldValue(UserInfo userInfo, Map<String, String> userMap) {
        for (Map.Entry<String, String> ent : userMap.entrySet()) {
            String fieldKey = ent.getKey();
            if (Strings.CS.equalsAny(fieldKey,"loginName", "userWord", "memberOf")) continue;
            if ("emailId".equals(fieldKey)) {
                String regEmail = ent.getValue();
                if (StringUtils.isNotBlank(regEmail) && regEmail.length() < 60 &&
                        !regEmail.equals(userInfo.getEmailId()) && !userInfoDao.isExistsEmailId(userInfo.getUserCode(), regEmail)) {
                    userInfo.setEmailId(regEmail);
                }
                continue;
            }
            if ("phoneNumber".equals(fieldKey)) {
                String regCellPhone = ent.getValue();
                if (StringUtils.isNotBlank(regCellPhone) && regCellPhone.length() <= 15 &&
                        !regCellPhone.equals(userInfo.getPhoneNumber()) &&
                        !userInfoDao.isExistsPhoneNumber(userInfo.getUserCode(), regCellPhone)) {
                    userInfo.setPhoneNumber(regCellPhone);
                }
                continue;
            }
            if ("userStatus".equals(fieldKey)) {
                boolean isDisable = Strings.CS.equalsAny(ent.getValue(),
                        "F", "false", "514", "546", "66050", "66080", "66082");
                userInfo.setUserStatus(isDisable ? "F" : "T");
                continue;
            }
            ReflectionOpt.setFieldValue(userInfo, fieldKey, ent.getValue(), String.class);
        }
    }


    @Override
    public int synchroniseUserDirectory(TenantUserDirectory directory) {
        if (!isLdapDirectory(directory) || StringUtils.isBlank(directory.getDirectoryUrl())) {
            return -2;
        }
        String topUnit = directory.getTopUnit();
        Date now = DatetimeOpt.currentUtilDate();
        LdapContext ctx = null;
        try {
            Properties env = createUserEnv(directory, directory.getUserName(), directory.fetchUserPassword());
            ctx = new InitialLdapContext(env, null);
            Map<String, UnitInfo> allUnits = synchroniseUnits(ctx, directory, topUnit, now);
            synchroniseUsers(ctx, directory, topUnit, now, allUnits);
            // 同步完成后统一刷新本租户缓存：批量同步涉及大量用户/机构/角色变更，
            // 逐条 evict 会重复失效整个租户缓存，故同步结束后统一 evict 一次。
            CodeRepositoryCache.evictCache("UserInfo", topUnit);
            CodeRepositoryCache.evictCache("UnitInfo", topUnit);
            CodeRepositoryCache.evictCache("UserUnit", topUnit);
            CodeRepositoryCache.evictCache("RoleUser", topUnit);
            return 0;
        } catch (NamingException e) {
            logger.error("同步LDAP用户目录失败: {}", e.getMessage(), e);
            return -1;
        } finally {
            closeLdapContext(ctx);
        }
    }

    private Map<String, UnitInfo> synchroniseUnits(LdapContext ctx, TenantUserDirectory directory,
                                                   String topUnit, Date now) throws NamingException {
        JSONObject searchParams = directory.getExtProps() == null ? new JSONObject() : directory.getExtProps();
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

    private void synchroniseUsers(LdapContext ctx, TenantUserDirectory directory, String topUnit,
                                  Date now, Map<String, UnitInfo> allUnits) throws NamingException {
        JSONObject searchParams = directory.getExtProps() == null ? new JSONObject() : directory.getExtProps();
        String userSearchBase = StringBaseOpt.castObjectToString(searchParams.getString("userSearchBase"),
                "CN=Users,DC=com");
        String userSearchFilter = StringBaseOpt.castObjectToString(searchParams.getString("userSearchFilter"),
                "(&(objectCategory=person)(objectClass=user))");
        String userUnitField = StringBaseOpt.castObjectToString(searchParams.getString("userUnitField"),
                "memberOf");

        Map<String, Object> userFields = CollectionsOpt.objectToMap(searchParams.get("userFieldMap"));
        String[] userFieldNames = extractFieldNames(userFields);
        // 机构关联属性独立于用户字段映射，必须显式请求才能从 LDAP 返回。
        String[] allFieldNames = new String[userFieldNames.length + 1];
        System.arraycopy(userFieldNames, 0, allFieldNames, 0, userFieldNames.length);
        allFieldNames[userFieldNames.length] = userUnitField;

        SearchControls searchCtls = new SearchControls();
        searchCtls.setSearchScope(SearchControls.SUBTREE_SCOPE);
        searchCtls.setReturningAttributes(allFieldNames);

        NamingEnumeration<SearchResult> answer = ctx.search(userSearchBase, userSearchFilter, searchCtls);
        while (answer.hasMoreElements()) {
            SearchResult sr = answer.next();
            Attributes attrs = sr.getAttributes();

            Map<String, String> userMap = fetchAttributeMap(attrs, userFields);
            if (StringUtils.isBlank(userMap.get("userName")) ||
                StringUtils.isBlank(userMap.get("loginName"))) {
                continue;
            }

            String userWord = directory.getTopUnit() +":"+ userMap.get("loginName");
            UserInfo userInfo = userInfoDao.getUserByUserWord(userWord);
            boolean isNewUser = (userInfo == null);
            if (isNewUser) {
                userInfo = createUser(directory, userMap,  now);
            }
            setUserFieldValue(userInfo, userMap);
            userInfo.setLastUpdateTime(now);
            if (isNewUser) {
                userInfoDao.saveUserInfo(userInfo);
            } else {
                userInfoDao.updateUserInfo(userInfo);
            }

            if (BooleanBaseOpt.ONE_CHAR_TRUE.equals(userInfo.getUserStatus())) {
                if (isNewUser && StringUtils.isNotBlank(directory.getDefaultUserRole())) {
                    UserRole role = new UserRole(userInfo.getUserCode(), directory.getDefaultUserRole(), topUnit);
                    role.setCreateTime(now);
                    role.setChangeDesc("LDAP同步时默认设置。");
                    userRoleDao.saveNewObject(role);
                }
                int c = synchroniseUserUnits(attrs, userUnitField, userInfo, topUnit, now, directory, allUnits);
                if(c == 0 && isNewUser){ // 没有对应的机构，则默认加入租户，供管理员处理
                    UserUnit userUnit = new UserUnit();
                    userUnit.setTopUnit(directory.getTopUnit());
                    userUnit.setUnitCode(directory.getTopUnit());
                    userUnit.setUserCode(userInfo.getUserCode());
                    userUnit.setLastUpdateTime(now);
                    userUnit.setRelType("T");
                    userUnit.setUserRank(directory.getDefaultRank());
                    userUnit.setUserStation(directory.getDefaultStation());
                    userUnitDao.saveNewObject(userUnit);
                }
            }
        }
    }

    private UnitInfo saveOrUpdateUnit(Map<String, String> unitMap, String topUnit, Date now) {
        UnitInfo unitInfo = unitInfoDao.getUnitByWord(topUnit, unitMap.get("unitWord"));
        if(unitInfo == null){
            unitInfo = new UnitInfo();
            unitInfo.setUnitStatus(BooleanBaseOpt.ONE_CHAR_TRUE);
            unitInfo.setUnitType("A");
            for(Map.Entry<String, String> ent : unitMap.entrySet()){
                ReflectionOpt.setFieldValue(unitInfo, ent.getKey(), ent.getValue(), String.class);
            }
            unitInfo.setTopUnit(topUnit);
            unitInfo.setCreateTime(now);
            unitInfoDao.saveNewUnitInfo(unitInfo);
        } else {
            if(StringUtils.isNotBlank(unitMap.get("unitName")) &&
                    !Strings.CS.equals(unitInfo.getUnitName(), unitMap.get("unitName"))) {
                for(Map.Entry<String, String> ent : unitMap.entrySet()){
                    ReflectionOpt.setFieldValue(unitInfo, ent.getKey(), ent.getValue(), String.class);
                }
                unitInfoDao.updateObject(unitInfo);
            }
        }
        return unitInfo;
    }

    private UserInfo createUser(TenantUserDirectory directory, Map<String, String> ldapUserInfo, Date now) {
        UserInfo userInfo = new UserInfo();
        userInfo.setUserStatus(BooleanBaseOpt.ONE_CHAR_TRUE);
        String loginName = ldapUserInfo.get("loginName");
        while (userInfoDao.isExistsLoginName(null, loginName)) {
            loginName = ldapUserInfo.get("loginName") + "_" + UuidOpt.randomString(4);
        }
        userInfo.setLoginName(loginName);
        userInfo.setCreateTime(now);
        userInfo.setUserType(ConstValueRepo.USER_TYPE_ADMIN_CREATE);
        userInfo.setUserWord(directory.getTopUnit() + ":" + ldapUserInfo.get("loginName"));
        return userInfo;
    }

    private int synchroniseUserUnits(Attributes attrs, String userUnitField, UserInfo userInfo,
                                     String topUnit, Date now, TenantUserDirectory directory,
                                     Map<String, UnitInfo> allUnits) throws NamingException {
        int count = 0;
        Attribute members = attrs.get(userUnitField);
        if (members != null) {
            NamingEnumeration<?> ms = members.getAll();
            while (ms.hasMoreElements()) {
                Object member = ms.next();
                String groupName = StringBaseOpt.objectToString(member);
                UnitInfo unit = allUnits.get(groupName);

                if (unit != null && BooleanBaseOpt.ONE_CHAR_TRUE.equals(unit.getUnitStatus())) {
                    if (!userUnitDao.isInUnit(unit.getUnitCode(), userInfo.getUserCode())) {
                        UserUnit userUnit = new UserUnit();
                        userUnit.setTopUnit(directory.getTopUnit());
                        userUnit.setUserUnitId(UuidOpt.getUuidAsString());
                        userUnit.setUnitCode(unit.getUnitCode());
                        userUnit.setUserCode(userInfo.getUserCode());
                        userUnit.setLastUpdateTime(now);
                        userUnit.setRelType(userUnitDao.isInTenant(topUnit, userInfo.getUserCode()) ? "T" : "F");
                        userUnit.setUserRank(directory.getDefaultRank());
                        userUnit.setUserStation(directory.getDefaultStation());
                        count ++;
                        userUnitDao.saveNewObject(userUnit);
                    }
                }
            }
        }
        return count;
    }

    private String[] extractFieldNames(Map<String, Object> fieldMap) {
        String[] fieldNames = new String[fieldMap.size()];
        int i = 0;
        for(Object obj : fieldMap.values()){
            fieldNames[i++] = StringBaseOpt.castObjectToString(obj);
        }
        return fieldNames;
    }

    private @NotNull Properties createUserEnv(TenantUserDirectory directory, String loginName, String password) {
        JSONObject searchParams = directory.getExtProps();
        String userURIFormat = searchParams.getString("userURIFormat");
        if(StringUtils.isBlank(userURIFormat)){
            userURIFormat = "{loginName}";
        }
        String userURI = Pretreatment.mapTemplateString(userURIFormat,
                CollectionsOpt.createHashMap("loginName", loginName, "topUnit", directory.getTopUnit()));
        Properties env = new Properties();
        env.put(Context.INITIAL_CONTEXT_FACTORY, "com.sun.jndi.ldap.LdapCtxFactory");
        env.put(Context.SECURITY_AUTHENTICATION, "simple");
        env.put(Context.SECURITY_PRINCIPAL, userURI);
        env.put(Context.SECURITY_CREDENTIALS, password);
        env.put(Context.PROVIDER_URL, directory.getDirectoryUrl());
        env.put(LDAP_CONNECT_TIMEOUT, LDAP_TIMEOUT_MILLIS);
        env.put(LDAP_READ_TIMEOUT, LDAP_TIMEOUT_MILLIS);
        return env;
    }

    private boolean authenticateUserByLdap(TenantUserDirectory directory, String loginName, String password) {
        final Properties userEnv = createUserEnv(directory, loginName, password);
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

    private void closeLdapContext(LdapContext ctx) {
        if (ctx != null) {
            try {
                ctx.close();
            } catch (Exception e) {
                logger.error("关闭LDAP连接失败: {}", e.getMessage());
            }
        }
    }

    public static String getAttributeString(Attribute attr){
        if(attr==null) return null;
        try {
            return StringBaseOpt.objectToString(attr.get());
        } catch (NamingException e) {
            logger.error(e.getMessage(), e);
            return null;
        }
    }

    private static Map<String, String> fetchAttributeMap(Attributes attr, Map<String, Object> fieldMap){
        Map<String, String> valueMap = new HashMap<>(fieldMap.size()+1);
        for(Map.Entry<String, Object> ent : fieldMap.entrySet()){
            valueMap.put(ent.getKey(),
                    getAttributeString(attr.get(StringBaseOpt.castObjectToString(ent.getValue()))));
        }
        return valueMap ;
    }

    @Override
    public UserInfo enterpriseLogin(LoginDto loginInfo, HttpServletRequest request) {
        Pair<UserInfo, String> validated = validateLdapCredential(loginInfo);
        UserInfo userInfo = validated.getLeft();
        String topUnit = validated.getRight();
        LoginContext ctx = LoginContext.builder()
                .loginSource(loginInfo.getLoginSource())
                .autoLogin(loginInfo.getAutoLogin())
                .topUnit(topUnit)
                .applicationId(loginInfo.getApplicationId())
                .methodCode(ConstValueRepo.USER_LOGIN_TYPE_ENTERPRISE)
                .authLevel(1)
                .build();
        return LoginSessionHelper.completeLogin(request, userInfo, ctx, sessionDataManager, loginInfoDao);
    }

    /**
     * 校验 LDAP 目录凭证（含目录不存在时的 JIT 建号），返回校验通过的用户及其所属租户；
     * 不写 Session、不落登录记录。供 {@link LdapAuthenticationMethod} 复用。
     */
    @Override
    public Pair<UserInfo, String> validateLdapCredential(LoginDto loginInfo) {
        TenantUserDirectory directory = tenantUserDirectoryDao.getObjectById(loginInfo.getDirectoryId());
        if (!isLdapDirectory(directory) || StringUtils.isBlank(directory.getDirectoryUrl())) {
            throw new ObjectException(ResponseData.ERROR_USER_NOTFOUND, I18nSupport.getMessage("error.604.ldap_directory_not_found"));
        }

        boolean authenticated = authenticateUserByLdap(directory, loginInfo.getUsername(), loginInfo.getPassword());
        if(!authenticated){
            throw new ObjectException(ResponseData.ERROR_USER_LOGIN_ERROR, I18nSupport.getMessage("error.611.ldap_auth_failed"));
        }

        String topUnit = directory.getTopUnit();
        Date now = DatetimeOpt.currentUtilDate();
        UserInfo userInfo = userInfoDao.getUserByUserWord(directory.getTopUnit() +":"+ loginInfo.getUsername());

        if(userInfo == null){
            Map<String, String> ldapUserInfo = fetchUserLdapInfoByAdmin(directory, loginInfo.getUsername());
            if(ldapUserInfo == null || StringUtils.isBlank(ldapUserInfo.get("loginName"))){
                throw new ObjectException(ResponseData.ERROR_USER_NOTFOUND, I18nSupport.getMessage("error.604.ldap_user_info_not_found"));
            }
            userInfo = createUserFromLdap(directory, ldapUserInfo, topUnit, now);
        }
        return Pair.of(userInfo, topUnit);
    }

    private Map<String, String> fetchUserLdapInfoByAdmin(TenantUserDirectory directory, String loginName) {
        LdapContext ctx = null;
        try {
            Properties env = createUserEnv(directory, directory.getUserName(), directory.fetchUserPassword());
            ctx = new InitialLdapContext(env, null);
            JSONObject searchParams = directory.getExtProps() == null ? new JSONObject() : directory.getExtProps();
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
            String loginAttribute = resolveLoginAttribute(userFields);
            String searchFilterWithLogin = "(&" + userSearchFilter + "(" + loginAttribute + "={0}))";
            NamingEnumeration<SearchResult> answer = ctx.search(userSearchBase, searchFilterWithLogin,
                    new Object[]{loginName}, searchCtls);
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

    private boolean isLdapDirectory(TenantUserDirectory directory) {
        return directory != null
                && (StringUtils.isBlank(directory.getDirectoryType())
                || Strings.CI.equals("LDAP", directory.getDirectoryType()));
    }

    private String resolveLoginAttribute(Map<String, Object> userFields) {
        Object configured = userFields == null ? null : userFields.get("loginName");
        String attribute = StringBaseOpt.castObjectToString(configured, "sAMAccountName");
        // LDAP 属性名来自租户管理员配置，限制为普通属性标识符，避免把配置拼入过滤器语法。
        if (!attribute.matches("[A-Za-z][A-Za-z0-9-]*")) {
            throw new ObjectException(ResponseData.ERROR_USER_NOTFOUND,
                    I18nSupport.getMessage("error.604.ldap_config_invalid"));
        }
        return attribute;
    }

    private UserInfo createUserFromLdap(TenantUserDirectory directory, Map<String, String> ldapUserInfo,
                                       String topUnit, Date now) {
        if(StringUtils.isBlank(ldapUserInfo.get("userName")) ||
           StringUtils.isBlank(ldapUserInfo.get("loginName"))){
            throw new ObjectException(ResponseData.ERROR_USER_NOTFOUND,
                    I18nSupport.getMessage("error.611.ldap_user_info_incomplete"));
        }
        UserInfo userInfo = createUser(directory, ldapUserInfo, now);
        setUserFieldValue(userInfo, ldapUserInfo);
        userInfo.setLastUpdateTime(now);
        userInfoDao.saveUserInfo(userInfo);

        if(StringUtils.isNotBlank(directory.getDefaultUserRole())) {
            UserRole role = new UserRole(userInfo.getUserCode(), directory.getDefaultUserRole(), topUnit);
            role.setCreateTime(now);
            role.setChangeDesc("LDAP登录时自动创建。");
            userRoleDao.saveNewObject(role);
        }
        int userUnitCount = 0;
        String memberOf = ldapUserInfo.get("memberOf");
        if(StringUtils.isNotBlank(memberOf)) {
            String[] unitWords = memberOf.split(";");
            for(String groupName : unitWords) {
                if(StringUtils.isBlank(groupName)) {
                    continue;
                }
                UnitInfo unit = unitInfoDao.getUnitByWord(topUnit, groupName);
                if (unit != null && BooleanBaseOpt.ONE_CHAR_TRUE.equals(unit.getUnitStatus())) {
                    UserUnit userUnit = new UserUnit();
                    userUnit.setTopUnit(directory.getTopUnit());
                    userUnit.setUserUnitId(UuidOpt.getUuidAsString());
                    userUnit.setUnitCode(unit.getUnitCode());
                    userUnit.setUserCode(userInfo.getUserCode());
                    userUnit.setLastUpdateTime(now);
                    userUnit.setRelType(userUnitCount == 0 ? "T" : "F");
                    userUnit.setUserRank(directory.getDefaultRank());
                    userUnit.setUserStation(directory.getDefaultStation());
                    userUnitDao.saveNewObject(userUnit);
                    userUnitCount++;
                }
            }
        }
        if(userUnitCount == 0){
            UserUnit userUnit = new UserUnit();
            userUnit.setTopUnit(directory.getTopUnit());
            userUnit.setUserUnitId(UuidOpt.getUuidAsString());
            userUnit.setUnitCode(directory.getTopUnit());
            userUnit.setUserCode(userInfo.getUserCode());
            userUnit.setLastUpdateTime(now);
            userUnit.setRelType("T");
            userUnit.setUserRank(directory.getDefaultRank());
            userUnit.setUserStation(directory.getDefaultStation());
            userUnitDao.saveNewObject(userUnit);
        }
        // LDAP 登录按需创建单用户后，刷新本租户缓存及该用户权限缓存
        CodeRepositoryCache.evictCache("UserInfo", topUnit);
        CodeRepositoryCache.evictCache("UserUnit", topUnit);
        CodeRepositoryCache.evictCache("RoleUser", topUnit);
        SecurityMetadata.evictUserPowerInfo(userInfo.getUserCode());
        return userInfo;
    }


}
