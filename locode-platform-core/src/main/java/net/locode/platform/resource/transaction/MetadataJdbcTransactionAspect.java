package net.locode.platform.resource.transaction;

import org.aspectj.lang.ProceedingJoinPoint;
import org.aspectj.lang.annotation.Around;
import org.aspectj.lang.annotation.Aspect;
import org.aspectj.lang.annotation.Pointcut;
import org.springframework.stereotype.Component;

/**
 * JDBC 事务边界。提交、回滚和释放必须在同一个 advice 中完成，避免
 * {@code @AfterReturning}/{@code @AfterThrowing} 分离后遗漏 checked exception、Error
 * 或吞掉提交异常。
 */
@Aspect
@Component
public class MetadataJdbcTransactionAspect {

    @Pointcut("@annotation(net.locode.platform.resource.transaction.MetadataJdbcTransaction)")
    public void transactionAspect() {
    }

    @Around("transactionAspect() && @annotation(transaction)")
    public Object doAround(ProceedingJoinPoint joinPoint, MetadataJdbcTransaction transaction)
            throws Throwable {
        TransactionScope scope = AbstractSourceConnectThreadHolder.beginScope();
        try {
            Object result = joinPoint.proceed();
            scope.commit();
            return result;
        } catch (Throwable exception) {
            scope.rollback(exception);
            throw exception;
        } finally {
            scope.close();
        }
    }
}
