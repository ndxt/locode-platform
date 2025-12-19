package net.locode.platform.pm.service.impl;

import net.locode.platform.application.service.HistoryManager;
import net.locode.platform.pm.dao.HelpDocDao;
import net.locode.platform.pm.service.HelpDocManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
public class HelpDocManagerImpl implements HelpDocManager {

    @Autowired
    private HelpDocDao helpDocDao;


}
