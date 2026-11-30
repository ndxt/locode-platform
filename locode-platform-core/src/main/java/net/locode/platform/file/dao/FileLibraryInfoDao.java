package net.locode.platform.file.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.file.po.FileLibraryInfo;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public class FileLibraryInfoDao extends BaseDaoImpl<FileLibraryInfo, String> {

    /** Current read and shared lock for workgroup membership and library deletion. */
    public FileLibraryInfo getLibraryForUpdate(String libraryId) {
        List<FileLibraryInfo> rows = listObjectsBySql(
                "select * from F_FILE_LIBRARY_INFO where LIBRARY_ID=? for update",
                new Object[]{libraryId});
        return rows == null || rows.isEmpty() ? null : rows.get(0);
    }

    /** Current read after locking the owning user, including deleted records. */
    public List<FileLibraryInfo> listPersonalLibrariesForUpdate(String userCode) {
        return listObjectsBySql("select * from F_FILE_LIBRARY_INFO"
                        + " where LIBRARY_TYPE='P' and OWN_USER=? for update",
                new Object[]{userCode});
    }

    /** Current read after locking the owning institution, including deleted records. */
    public List<FileLibraryInfo> listOrganizationLibrariesForUpdate(String topUnit, String unitCode) {
        return listObjectsBySql("select * from F_FILE_LIBRARY_INFO"
                        + " where TOP_UNIT=? and LIBRARY_TYPE='U' and OWN_UNIT=? for update",
                new Object[]{topUnit, unitCode});
    }

}
