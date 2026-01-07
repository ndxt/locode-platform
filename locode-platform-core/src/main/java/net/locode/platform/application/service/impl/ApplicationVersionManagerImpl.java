package net.locode.platform.application.service.impl;

import net.locode.platform.application.dao.ApplicationVersionDao;
import net.locode.platform.application.service.ApplicationVersionManager;
import net.locode.platform.resource.service.TableStructManager;
import net.locode.platform.workflow.service.FlowDefine;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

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
