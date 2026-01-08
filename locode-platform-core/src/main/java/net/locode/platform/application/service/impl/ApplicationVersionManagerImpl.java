package net.locode.platform.application.service.impl;

import net.locode.platform.application.dao.ApplicationVersionDao;
import net.locode.platform.application.service.ApplicationVersionManager;
import net.locode.platform.resource.service.TableStructManager;
import net.locode.platform.workflow.service.FlowDefine;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * repo中的目录结构
 * apps/ - 应用相关文件夹
 *   + application.json / - 应用信息文件
 *   + modules/ - 模块相关文件 模块ID为目录名，每个模块一个文件夹
 *      + flowContext.json / - 流程上下文文件
 *      + apis/ - API相关文件夹， 一个接口一个文件
 *      + pages/ - 页面相关文件夹， 一个页面一个文件
 *      + flows/ - 流程相关文件夹， 一个流程一个文件
 * resource/ - 资源相关文件夹
 *    + resources.json / - 数据与服务定义文件
 *    + checkRules.json / - 校验规则文件
 *    + roleFormulas.json/ - 权限表达式文件
 *    + dictionaries / - 字典相关文件夹，一个数据字典一个文件
 * files/ - 静态文件相关文件
 *    + fileFolders.json / - 文件夹信息列表
 *    + fileList.json / - 文件信息列表
 *    + folder1 / - 文件夹1 用于存放文件
 */
@Service
@Transactional
public class ApplicationVersionManagerImpl implements ApplicationVersionManager {

    @Autowired
    private ApplicationVersionDao applicationVersionDao;

    @Autowired
    private ExchangeManagerImpl exchangeManager;

    @Autowired
    private GitRepoManagerImpl gitRepoManager;
    //用户发布表结构
    @Autowired
    private TableStructManager tableStructManager;
    //用于发布流程
    @Autowired
    private FlowDefine flowDefine;

    //1. 从开发环境（草稿）创建版本

    //2. 从运行环境 创建版本

    //3. 将版本提交到 Git仓库

    //4. 从git获取版本

    //5. 从文件版本导入开发环境

    //6. 从文件版本导入运行环境 : 调用导入到开发环境，然后调用 页面、接口 和 流程的发布操作

    //7. 下载版本

    //8. 上传版本

    //9. 删除版本

}
