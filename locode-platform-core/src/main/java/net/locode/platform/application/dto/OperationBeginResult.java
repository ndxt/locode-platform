package net.locode.platform.application.dto;

import net.locode.platform.application.po.ApplicationVersionOperation;

/** Internal only: created=false means return/reconcile the original operation, never resample it. */
public record OperationBeginResult(ApplicationVersionOperation operation, boolean created) { }
