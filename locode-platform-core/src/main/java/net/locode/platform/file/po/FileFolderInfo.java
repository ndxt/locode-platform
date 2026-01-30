package net.locode.platform.file.po;

import com.centit.support.database.orm.GeneratorTime;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "f_file_folder_info")
@Schema(title = "文件目录信息", description="文件目录信息")
public class FileFolderInfo implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "folder_id")
    @Schema(title = "文件夹id", description = "文件夹id")
    @ValueGenerator(strategy = GeneratorType.UUID22, occasion = GeneratorTime.NEW)
    private String folderId;

    @Column(name = "library_id")
    @Schema(title = "库id", description = "库id")
    private String libraryId;

    @Column(name = "folder_name")
    @Schema(title = "文件夹名称", description = "文件夹名称")
    private String folderName;

    @Column(name = "parent_folder")
    @Schema(title = "上级文件夹", description = "上级文件夹")
    private String parentFolder;

    //power  A ： anonymous， 这个只限于 项目静态文件/资源文件的读取，一般位于 项目的 static目录下 ::  静态资源文档，图标、图片
    //       G ： global 这个只要用户登录就可以访问
    //       T ： tenant 这个要求是相同租户的用户才能访问 :: 读取 默认值
    //       W ： workgroup 这个要求在同一个工作组下的用户才能访问，比如项目的开发人员 :: 研发文档 ： 写默认值
    //       U ： unit 对 libraryType = 'U' 考虑用户属于 library.ownUnit 这个机构才可以访问
    //       O ： owner 这个要求是文件夹的所有者 才可以访问
    //       P ： private 这个只能通过平台组件操作，不能直接通过文件服务器接口获得。项目
    @Column(name = "read_power")
    @Schema(title = "读文件权限", description = "读文件权限")
    private String readPower;

    @Column(name = "write_power")
    @Schema(title = "写文件权限", description = "写文件权限")
    private String writePower;

    @Column(name = "creator")
    @Schema(title = "创建人", description = "创建人")
    private String creator;

    @Column(name = "create_time")
    @Schema(title = "创建时间", description = "创建时间")
    private Date createTime;

    @Column(name = "last_updator")
    @Schema(title = "修改人", description = "修改人")
    private String lastUpdator;

    @Column(name = "last_update_time")
    @Schema(title = "修改时间", description = "修改时间")
    private Date lastUpdateTime;

    @Column(name = "source_id")
    @Schema(title = "源文件夹id", description = "源文件夹id")
    private String sourceId;

    public FileFolderInfo(){
        readPower = "T";
        writePower = "W";
    }

}
