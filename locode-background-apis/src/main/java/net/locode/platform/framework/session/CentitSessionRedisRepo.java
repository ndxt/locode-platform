package net.locode.platform.framework.session;

import org.apache.commons.lang3.StringUtils;
import org.springframework.session.Session;
import org.springframework.session.data.redis.RedisIndexedSessionRepository;

import java.util.Map;

public class CentitSessionRedisRepo implements CentitSessionRepo {

    private final RedisIndexedSessionRepository sessionRepository;

    public CentitSessionRedisRepo(RedisIndexedSessionRepository sessionRepository){
        this.sessionRepository = sessionRepository;
    }
    @Override
    public void kickSessionByName(String loginName, String exceptSessionId) {
        Map<String, ? extends Session> mapSession = this.sessionRepository.findByPrincipalName(loginName);
        if(mapSession!=null) {
            for (Map.Entry<String, ? extends Session> ent : mapSession.entrySet()) {
                String sid = ent.getValue().getId();
                if(!StringUtils.equals(sid, exceptSessionId)) {
                    this.sessionRepository.deleteById(sid);
                }
            }
        }
    }

}
