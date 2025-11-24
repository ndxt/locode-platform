package net.locode.platform.framework.userunitengine;

import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserRole;
import net.locode.platform.system.po.UserUnit;
import org.apache.commons.lang3.StringUtils;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

public class SystemUserUnitFilterCalcContext
    extends AbstractUserUnitFilterCalcContext {

    public SystemUserUnitFilterCalcContext(String topUnit){
        super(topUnit);
    }

    @Override
    public List<UserInfo> listAllUserInfo(){
        return CodeRepositoryUtil.listAllUsers(this.getTopUnit());
    }

    @Override
    public List<UnitInfo> listAllUnitInfo() {
        return CodeRepositoryUtil.listAllUnits(this.getTopUnit());
    }

    @Override
    public List<UnitInfo> listSubUnit(String unitCode) {
        return CodeRepositoryUtil.listSubUnits(this.getTopUnit(), unitCode);
    }

    @Override
    public UnitInfo getUnitInfoByCode(String unitCode) {
        return CodeRepositoryUtil.getUnitInfoByCode(this.getTopUnit(), unitCode);
    }

    @Override
    public UserInfo getUserInfoByWord(String userWord) {
        for(UserInfo ui : CodeRepositoryUtil.listAllUsers(this.getTopUnit())){
            if(StringUtils.equals(userWord, ui.getUserWord())){
                return ui;
            }
        }
        return null;
    }

    @Override
    public UnitInfo getUnitInfoByWord(String unitWord) {
        for(UnitInfo ui : CodeRepositoryUtil.listAllUnits(this.getTopUnit())){
            if(StringUtils.equals(unitWord, ui.getUnitWord())){
                return ui;
            }
        }
        return null;
    }

    @Override
    public UnitInfo getUnitInfoByDepNo(String depNo) {
        for(UnitInfo ui : CodeRepositoryUtil.listAllUnits(this.getTopUnit())){
            if(StringUtils.equals(depNo, ui.getDepNo())){
                return ui;
            }
        }
        return null;
    }

    @Override
    public List<UserUnit> listAllUserUnits() {
        return CodeRepositoryUtil.listAllUserUnits(this.getTopUnit());
    }

    @Override
    public List<UserUnit> listUnitUsers(String unitCode) {
        return CodeRepositoryUtil.listUnitUsers(this.getTopUnit(), unitCode);
    }

    @Override
    public List<UserUnit> listUserUnits(String userCode){
        return CodeRepositoryUtil.listUserUnits(this.getTopUnit(), userCode);
    }

    @Override
    public List<UserRole> listUserRoles(String userCode) {
        List<String> userRoles = SecurityMetadata.getUserRolesByTopUnit(this.getTopUnit(), userCode);
        if(userRoles==null) return List.of();
        List<UserRole> lsUserRole = new ArrayList<>(userRoles.size());
        for(String ur : userRoles){
            lsUserRole.add(new UserRole(userCode, ur, this.getTopUnit()));
        }
        return lsUserRole;
    }

    @Override
    public List<UserRole> listRoleUsers(String roleCode) {
        return CodeRepositoryUtil.listRoleUsers(this.getTopUnit(), roleCode);
    }

    @Override
    public Map<String, String> listAllStation() {
        return CodeRepositoryUtil.getLabelValueMap(this.getTopUnit(),
                ConstValueRepo.DATA_CATALOG_STATION, getLocalLang(), false);
    }

    @Override
    public Map<String, String> listAllRank() {
        return CodeRepositoryUtil.getLabelValueMap(this.getTopUnit(),
                ConstValueRepo.DATA_CATALOG_RANK, getLocalLang(), false);
    }

    @Override
    public UserInfo getUserInfoByCode(String userCode) {
        return CodeRepositoryUtil.getUserInfoByCode(this.getTopUnit(), userCode);
    }

}
