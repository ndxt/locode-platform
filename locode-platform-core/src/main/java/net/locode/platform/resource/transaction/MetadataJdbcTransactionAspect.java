package net.locode.platform.resource.transaction;

import org.aspectj.lang.ProceedingJoinPoint;
import org.aspectj.lang.annotation.Around;
import org.aspectj.lang.annotation.Aspect;
import org.aspectj.lang.annotation.Pointcut;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.sql.SQLException;

/**
 * JDBC 事务边界。提交、回滚和释放必须在同一个 advice 中完成，避免
 * {@code @AfterReturning}/{@code @AfterThrowing} 分离后遗漏 checked exception、Error
 * 或吞掉提交异常。
 */
@Aspect
@Component
public class MetadataJdbcTransactionAspect {

    protected static final Logger logger = LoggerFactory.getLogger(MetadataJdbcTransactionAspect.class);

    @Pointcut("@annotation(net.locode.platform.resource.transaction.MetadataJdbcTransaction)")
    public void transactionAspect() {
    }

    @Around("transactionAspect() && @annotation(transaction)")
    public Object doAround(ProceedingJoinPoint joinPoint, MetadataJdbcTransaction transaction)
            throws Throwable {
        try {
            Object result = joinPoint.proceed();
            AbstractSourceConnectThreadHolder.commitAndRelease();
            return result;
        } catch (Throwable exception) {
            try {
                AbstractSourceConnectThreadHolder.rollbackAndRelease();
            } catch (SQLException cleanupException) {
                exception.addSuppressed(cleanupException);
                logger.error("事务回滚或资源释放异常", cleanupException);
            }
            throw exception;
        }
    }
}
