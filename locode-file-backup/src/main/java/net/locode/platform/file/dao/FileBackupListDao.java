package net.locode.platform.file.dao;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.DBType;
import net.locode.platform.file.po.FileBackupInfo;
import net.locode.platform.file.po.FileBackupList;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Repository;

@Repository
public class FileBackupListDao extends BaseDaoImpl<FileBackupList, JSONObject> {

    public int createBackupList(FileBackupInfo backupInfo){
        StringBuilder sql = new StringBuilder("insert into F_FILE_BACKUP_LIST(BACKUP_ID, FILE_ID, BACKUP_STATUS)")
            .append(" select '").append(backupInfo.getBackupId())
            .append("', FILE_ID, 'I' from F_FILE_INFO ");
        int n=0;
        if(StringUtils.isNotBlank(backupInfo.getApplicationId())){
            sql.append("where library_id = :applicationId");
            n++;
        }
        if(backupInfo.getBeginTime() !=null){
            sql.append( n>0 ? " and" : "where ");
            sql.append(" CREATE_TIME >= :beginTime");
            n++;
        }
        if(backupInfo.getEndTime() !=null){
            sql.append( n>0 ? " and" : "where ");
            sql.append(" CREATE_TIME < :endTime");
        }
        return DatabaseOptUtils.doExecuteNamedSql(this, sql.toString(), JSONObject.from(backupInfo));
    }

    public JSONArray getBackupList(FileBackupInfo backupInfo, int limit){
        String sqlSen = "select  a.FILE_ID, c.FILE_MD5, b.file_name, b.top_unit, b.library_id," +
                " b.folder_id, b.file_catalog, b.file_type, b.file_Desc, b.module_id," +
                " b.opt_tag, b.file_owner, b.creator, b.create_time, b.file_unit," +
                " b.preview_file_md5, b.preview_type, b.APPLICATION_ID, c.FILE_STORE_PATH, c.IS_TEMP " +
            " from F_FILE_BACKUP_LIST a join F_FILE_INFO b on a.FILE_ID=b.FILE_ID " +
            " join F_FILE_STORE_INFO c on b.FILE_MD5 = c.FILE_MD5" +
            " where a.BACKUP_ID = '" + backupInfo.getBackupId() +"' and a.BACKUP_STATUS='I' ";
        DBType dbType = this.getDBtype();
        sqlSen = switch (dbType) {
            case Oracle, DM, KingBase, GBase, Oscar -> sqlSen + " and rownum <= " + limit;
            case DB2 -> limit > 1 ? sqlSen + " fetch first " + limit + " rows only" :
                    sqlSen + " fetch first 1 row only";
            case SqlServer, Access -> "select top " + limit + sqlSen.substring(6);
            case MySql, H2, PostgreSql -> sqlSen + " limit " + limit;
            default -> throw new ObjectException(ObjectException.ORM_METADATA_EXCEPTION,
                    "不支持的数据库类型：" + dbType);
        };
        return DatabaseOptUtils.listObjectsBySqlAsJson(this, sqlSen);
    }

    public void deleteFileList(String backupId, String fileId){
        String sqlSen = "delete from F_FILE_BACKUP_LIST where BACKUP_ID = '" + backupId +"' and FILE_ID = '" + fileId +"'";
        DatabaseOptUtils.doExecuteSql(this, sqlSen);
    }

    public void markError(String backupId, String fileId){
        String sqlSen = "update F_FILE_BACKUP_LIST set BACKUP_STATUS = 'E' where BACKUP_ID = '" + backupId +"' and FILE_ID = '" + fileId +"'";
        DatabaseOptUtils.doExecuteSql(this, sqlSen);
    }

}
