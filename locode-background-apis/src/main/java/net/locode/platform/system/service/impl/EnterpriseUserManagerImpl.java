package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.*;
import com.centit.support.common.ObjectException;
import com.centit.support.compiler.Pretreatment;
import com.centit.support.image.CaptchaImageUtil;
import com.centit.support.security.SecurityOptUtils;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.dao.*;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.po.*;
import net.locode.platform.system.service.EnterpriseUserManager;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.text.StringEscapeUtils;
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
import java.util.*;

@Service
@Transactional
public class EnterpriseUserManagerImpl implements EnterpriseUserManager {
    private static final Logger logger = LoggerFactory.getLogger(EnterpriseUserManagerImpl.class);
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

    @Override
    public List<TenantUserDirectory> listTenantUserDirectory(String topUnit) {
        return tenantUserDirectoryDao.listTenantUserDirectory(topUnit);
    }

    @Override
    public List<TenantUserDirectory> listLoginUserDirectory() {
        return tenantUserDirectoryDao.listLoginUserDirectory();
    }

    @Override
    public TenantUserDirectory getTenantUserDirectoryById(String directoryId) {
        return tenantUserDirectoryDao.getObjectById(directoryId);
    }

    @Override
    public void saveTenantUserDirectory(TenantUserDirectory userDirectory) {
        tenantUserDirectoryDao.saveNewObject(userDirectory);
    }

    @Override
    public void updateTenantUserDirectory(TenantUserDirectory userDirectory) {
        tenantUserDirectoryDao.updateObject(userDirectory);
    }

    @Override
    public void deleteTenantUserDirectoryById(String directoryId) {
        tenantUserDirectoryDao.deleteObjectById(directoryId);
    }

    @Override
    public int synchroniseUserDirectory(String directoryId) {
        TenantUserDirectory directory = tenantUserDirectoryDao.getObjectById(directoryId);
        //String ldapURL = "LDAP://192.168.128.5:389";//ip:port ldap://192.168.128.5:389/CN=Users,DC=centit,DC=com
        if(directory == null || StringUtils.isBlank(directory.getDirectoryUrl()) ){
                //|| !"LDAP".equals(directory.getDirectoryType())){
            return -2;
        }
        String topUnit = directory.getTopUnit();
        JSONObject searchParams = directory.getExtProps();
        String unitSearchBase = StringBaseOpt.castObjectToString(searchParams.getString("unitSearchBase"),
                "CN=Users,DC=com");
        String unitSearchFilter =StringBaseOpt.castObjectToString(searchParams.getString("unitSearchFilter"),
                "(objectCategory=group)");
        String userSearchBase =StringBaseOpt.castObjectToString(searchParams.getString("userSearchBase"),
                "CN=Users,DC=com");
        String userSearchFilter =StringBaseOpt.castObjectToString(searchParams.getString("userSearchFilter"),
                "(&(objectCategory=person)(objectClass=user))");
        // {"displayName", "name", "sAMAccountName",
        //                "mail", "distinguishedName", "jobNo", "idCard", "mobilePhone", "description", "memberOf"}
        Map<String, Object> userFields = CollectionsOpt.objectToMap(searchParams.get("userFieldMap"));
        String [] userFieldNames = new String[userFields.size()];
        int i = 0;
        for(Object obj : userFields.values()){
            userFieldNames[i++] = StringBaseOpt.castObjectToString(obj);
        }

        Map<String, Object> unitFields = CollectionsOpt.objectToMap(searchParams.get("unitFieldMap"));
        String [] unitFieldNames = new String[unitFields.size()];
        i = 0;
        for(Object obj : unitFields.values()){
            unitFieldNames[i++] = StringBaseOpt.castObjectToString(obj);
        }
        String userUnitField = StringBaseOpt.castObjectToString(searchParams.getString("userUnitField"),
                "memberOf");

        String userURIFormat = searchParams.getString("userURIFormat");
        if(StringUtils.isBlank(userURIFormat)){
            userURIFormat = "{loginName}";
        }
        String userURI = Pretreatment.mapTemplateString(userURIFormat,
                CollectionsOpt.createHashMap("loginName", directory.getUserName(), "topUnit", topUnit));

        final Properties env = getProperties(directory, directory.fetchUserPassword(), userURI);
        Date now = DatetimeOpt.currentUtilDate();
        try {
            LdapContext ctx = new InitialLdapContext(env, null);
            SearchControls searchCtls = new SearchControls();
            searchCtls.setSearchScope(SearchControls.SUBTREE_SCOPE);
            Map<String, UnitInfo> allUnits = new HashMap<>();

            searchCtls.setReturningAttributes(unitFieldNames);
            NamingEnumeration<SearchResult> answer = ctx.search(unitSearchBase, unitSearchFilter, searchCtls);
            while (answer.hasMoreElements()) {
                SearchResult sr = answer.next();
                Attributes attrs = sr.getAttributes();
                Map<String, String> unitMap = fetchAttributeMap( attrs, unitFields);
                if(StringUtils.isBlank(unitMap.get("unitName")) || StringUtils.isBlank(unitMap.get("unitWord"))){
                    continue;
                }
                UnitInfo unitInfo = unitInfoDao.getUnitByWord(unitMap.get("unitWord"));
                if(unitInfo==null){
                    unitInfo = new UnitInfo();
                    unitInfo.setUnitStatus(BooleanBaseOpt.ONE_CHAR_TRUE);
                    unitInfo.setUnitType("A");

                    for(Map.Entry<String, String> ent : unitMap.entrySet()){
                        ReflectionOpt.setFieldValue(unitInfo, ent.getKey(), ent.getValue(), String.class);
                    }

                    unitInfo.setTopUnit(directory.getTopUnit());
                    //saveNewObject 会自动生成 unitCode
                    unitInfoDao.saveNewObject(unitInfo);
                    unitInfo.setUnitPath("/"+unitInfo.getUnitCode());
                    unitInfoDao.updateObject(unitInfo);
                } else { //机构名称变换才更新，减少不必要的更新操作
                    if(StringUtils.isNotBlank(unitMap.get("unitName")) &&
                            !StringUtils.equals(unitInfo.getUnitName(), unitMap.get("unitName"))) {
                        for(Map.Entry<String, String> ent : unitMap.entrySet()){
                            ReflectionOpt.setFieldValue(unitInfo, ent.getKey(), ent.getValue(), String.class);
                        }
                        unitInfoDao.updateObject(unitInfo);
                    }
                }
                allUnits.put(unitMap.get("unitWord"), unitInfo);
            }

            searchCtls.setReturningAttributes(userFieldNames);
            answer = ctx.search(userSearchBase, userSearchFilter, searchCtls);
            while (answer.hasMoreElements()) {
                SearchResult sr = answer.next();
                Attributes attrs = sr.getAttributes();

                Map<String, String> userMap = fetchAttributeMap(attrs, userFields);
                if (StringUtils.isBlank(userMap.get("userName")) || StringUtils.isBlank(userMap.get("loginName"))
                        || StringUtils.isBlank(userMap.get("userWord"))) {
                    continue;
                }

                boolean createUser = false;
                UserInfo userInfo = userInfoDao.getUserByUserWord(userMap.get("userWord"));
                if (userInfo == null) {
                    userInfo = new UserInfo();
                    userInfo.setUserStatus(BooleanBaseOpt.ONE_CHAR_TRUE);
                    userInfo.setLoginName(topUnit + "_" +userMap.get("loginName"));
                    userInfo.setCreateTime(now);
                    userInfo.setUserWord(userMap.get("userWord"));
                    createUser = true;
                }
                for (Map.Entry<String, String> ent : userMap.entrySet()) {
                    String fieldKey = ent.getKey();
                    if (StringUtils.equalsAny(fieldKey,"loginName", "userWord")) continue;
                    if ("emailId".equals(fieldKey)) {
                        String regEmail = ent.getValue();
                        if (StringUtils.isNotBlank(regEmail) && regEmail.length() < 60 &&
                                !regEmail.equals(userInfo.getEmailId()) &&
                                userInfoDao.getUserByEmailId(regEmail) == null) {
                            userInfo.setEmailId(regEmail);
                        }
                        continue;
                    }
                    if ("phoneNumber".equals(fieldKey)) {
                        String regCellPhone = ent.getValue();
                        if (StringUtils.isNotBlank(regCellPhone) && regCellPhone.length() <= 15 &&
                                !regCellPhone.equals(userInfo.getPhoneNumber()) &&
                                userInfoDao.getUserByPhoneNumber(regCellPhone) == null) {
                            userInfo.setPhoneNumber(regCellPhone);
                        }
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

                userInfo.setLastUpdateTime(now);
                if (createUser) {
                    userInfoDao.saveUserInfo(userInfo);
                } else {
                    userInfoDao.updateUserInfo(userInfo);
                }
                // 如果已经是禁用的用户，不再同步用户的其他信息
                if (BooleanBaseOpt.ONE_CHAR_TRUE.equals(userInfo.getUserStatus())) { // 新建用户 设置角色
                    if (createUser && StringUtils.isNotBlank(directory.getDefaultUserRole())) {
                        UserRole role = new UserRole(userInfo.getUserCode(), directory.getDefaultUserRole(), topUnit);
                        role.setCreateTime(now);
                        role.setChangeDesc("LDAP同步时默认设置。");
                        userRoleDao.saveNewObject(role);
                    }
                    // 同步机构
                    Attribute members = attrs.get(userUnitField);
                    if (members != null) {
                        NamingEnumeration<?> ms = members.getAll();
                        while (ms.hasMoreElements()) {
                            Object member = ms.next();
                            String groupName = StringBaseOpt.objectToString(member);
                            UnitInfo u = allUnits.get(groupName);
                            if (u != null && BooleanBaseOpt.ONE_CHAR_TRUE.equals(u.getUnitStatus())) {
                                if (!userUnitDao.isInUnit(u.getUnitCode(), userInfo.getUserCode())) {
                                    UserUnit uu = new UserUnit();
                                    uu.setUserUnitId(UuidOpt.getUuidAsString());
                                    uu.setUnitCode(u.getUnitCode());
                                    uu.setUserCode(userInfo.getUserCode());
                                    uu.setLastUpdateTime(now);
                                    uu.setRelType(userUnitDao.isInTenant(topUnit, userInfo.getUserCode())?"T":"F");
                                    uu.setUserRank(directory.getDefaultRank());
                                    uu.setUserStation(directory.getDefaultStation());
                                    userUnitDao.saveNewObject(uu);
                                }
                            }
                        }
                    }
                }
            }

            ctx.close();
            return 0;
        }catch (NamingException e) {
            logger.error(e.getMessage(),e);
            return -1;
        }
    }

    public static String getAttributeString(Attribute attr){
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
        TenantUserDirectory directory = tenantUserDirectoryDao.getObjectById(loginInfo.getDirectoryId());
        if(directory == null || StringUtils.isBlank(directory.getDirectoryUrl())){
            throw new ObjectException(ResponseData.ERROR_USER_NOTFOUND, "用户目录不存在！");
        }

        String userWord = checkUserPasswordByDn(directory, loginInfo.getUsername(), loginInfo.getPassword());
        return userInfoDao.getUserByUserWord(userWord);
    }

    private static String checkUserPasswordByDn(TenantUserDirectory directory, String loginName, String password) {
        JSONObject searchParams = directory.getExtProps();
        String userURIFormat = searchParams.getString("userURIFormat");
        if(StringUtils.isBlank(userURIFormat)){
            userURIFormat = "{loginName}";
        }
        String userURI = Pretreatment.mapTemplateString(userURIFormat,
                CollectionsOpt.createHashMap("loginName", loginName, "topUnit", directory.getTopUnit()));

        final Properties env = getProperties(directory, password, userURI);
        LdapContext ctx = null;
        try {
            ctx = new InitialLdapContext(env, null);
            //Attributes attr  = ctx.getAttributes();
        } catch (Exception e) {
            logger.error(e.getMessage());
            return null;
        } finally {
            if (ctx != null) {
                try {
                    ctx.close();
                } catch (Exception e) {
                    logger.error(e.getMessage());
                }
            }
        }
        return null;
    }

    private static @NotNull Properties getProperties(TenantUserDirectory directory, String password, String userURI) {
        Properties env = new Properties();
        //String ldapURL = "LDAP://192.168.128.5:389";//ip:port ldap://192.168.128.5:389/CN=Users,DC=centit,DC=com
        env.put(Context.INITIAL_CONTEXT_FACTORY, "com.sun.jndi.ldap.LdapCtxFactory");
        env.put(Context.SECURITY_AUTHENTICATION, "simple");//"none","simple","strong"
        env.put(Context.SECURITY_PRINCIPAL, userURI);
        env.put(Context.SECURITY_CREDENTIALS, password);
        //"LDAP://192.168.128.5:389"
        env.put(Context.PROVIDER_URL, directory.getDirectoryUrl() );
        return env;
    }
}
