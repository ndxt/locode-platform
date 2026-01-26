package net.locode.platform.ai.service.impl;

import net.locode.platform.ai.dto.Text2SqlRequest;
import net.locode.platform.ai.service.Text2SqlManager;
import net.locode.platform.resource.dao.MetaTableDao;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

@Service
public class Text2SqlManagerImpl implements Text2SqlManager {

    @Autowired
    private MetaTableDao metaTableDao;

    @Override
    public Object generateParamsDriverSql(Text2SqlRequest request) {
        return null;
    }
}
