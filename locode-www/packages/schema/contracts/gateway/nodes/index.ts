import { defineContractProps, type ContractProps } from '../../../types/contract';
import type { GatewayComponentType, GatewayNodeContract } from '../shared';
import { startContract, startProps } from './start';
import { endContract, endProps } from './end';
import { dataDefinitionContract, dataDefinitionProps } from './data-definition';
import { metadataContract } from './metadata';
import { sqlQueryContract, sqlQueryProps } from './sql-query';
import { branchContract, branchProps } from './branch';
import { loopStartContract, loopStartProps } from './loop-start';
import { loopEndContract } from './loop-end';
import { loopBreakContract, loopBreakProps } from './loop-break';
import { loopContinueContract, loopContinueProps } from './loop-continue';
import { queryContract, queryProps } from './query';
import { updateContract, updateProps } from './update';
import { sqlRunContract, sqlRunProps } from './sql-run';
import { sqlWriteContract } from './sql-write';
import { commitContract } from './commit';
import { httpContract } from './http';
import { callModuleContract, callModuleProps } from './call-module';
import { defineDataContract, defineDataProps } from './define-data';
import { mapContract } from './map';
import { filterContract, filterProps } from './filter';
import { appendContract, appendProps } from './append';
import { desensitizeContract } from './desensitize';
import { assignmentContract } from './assignment';
import { checkContract, checkProps } from './check';
import { statContract } from './stat';
import { interLineContract } from './inter-line';
import { crossTableContract } from './cross-table';
import { sortContract } from './sort';
import { sortAsTreeContract } from './sort-as-tree';
import { toTreeContract } from './to-tree';
import { joinContract } from './join';
import { unionContract } from './union';
import { intersectContract } from './intersect';
import { minusContract } from './minus';
import { compareContract } from './compare';
import { scriptContract, scriptProps } from './script';
import { encryptContract } from './encrypt';
import { decipherContract } from './decipher';
import { signatureContract } from './signature';
import { esQueryContract } from './es-query';
import { esWriteContract } from './es-write';
import { redisReadContract } from './redis-read';
import { redisWriteContract } from './redis-write';
import { excelInContract } from './excel-in';
import { excelOutContract } from './excel-out';
import { zipContract } from './zip';
import { reportContract } from './report';
import { markShadeContract } from './mark-shade';
import { qrCodeContract } from './qr-code';
import { fileLoadContract } from './file-load';
import { fileSaveContract } from './file-save';
import { fileDeleteContract } from './file-delete';
import { fileAuthContract } from './file-auth';
import { chartImageContract } from './chart-image';
import { toPdfContract } from './to-pdf';
import { ftpUploadContract } from './ftp-upload';
import { ftpDownloadContract } from './ftp-download';
import { fileCheckContract } from './file-check';
import { fileMergeContract } from './file-merge';
import { csvReadContract } from './csv-read';
import { csvWriteContract } from './csv-write';
import { objReadContract } from './obj-read';
import { objWriteContract } from './obj-write';
import { sqliteOutContract } from './sqlite-out';
import { sqliteInContract } from './sqlite-in';
import { createFlowContract } from './create-flow';
import { submitFlowContract } from './submit-flow';
import { taskListContract } from './task-list';
import { taskManagerContract } from './task-manager';
import { flowRuntimeContract } from './flow-runtime';
import { flowStatusContract } from './flow-status';
import { flowDispatchContract } from './flow-dispatch';
import { unitFilterContract } from './unit-filter';
import { userFilterContract } from './user-filter';
import { userManagerContract } from './user-manager';
import { unitManagerContract } from './unit-manager';
import { userRoleMContract } from './user-role-m';
import { userUnitMContract } from './user-unit-m';
import { userRoleQContract } from './user-role-q';
import { userUnitQContract } from './user-unit-q';
import { dictionaryContract } from './dictionary';
import { noticeContract } from './notice';
import { logWriteContract } from './log-write';
import { logQueryContract } from './log-query';
import { serialNumberContract } from './serial-number';
import { sessionDataContract } from './session-data';
import { workCalendarContract } from './work-calendar';

export { startContract, startProps } from './start';
export { endContract, endProps } from './end';
export { dataDefinitionContract, dataDefinitionProps } from './data-definition';
export { metadataContract } from './metadata';
export { sqlQueryContract, sqlQueryProps } from './sql-query';
export { branchContract, branchProps } from './branch';
export { loopStartContract, loopStartProps } from './loop-start';
export { loopEndContract } from './loop-end';
export { loopBreakContract, loopBreakProps } from './loop-break';
export { loopContinueContract, loopContinueProps } from './loop-continue';
export { queryContract, queryProps } from './query';
export { updateContract, updateProps } from './update';
export { sqlRunContract, sqlRunProps } from './sql-run';
export { sqlWriteContract } from './sql-write';
export { commitContract } from './commit';
export { httpContract } from './http';
export { callModuleContract, callModuleProps } from './call-module';
export { defineDataContract, defineDataProps } from './define-data';
export { mapContract } from './map';
export { filterContract, filterProps } from './filter';
export { appendContract, appendProps } from './append';
export { desensitizeContract } from './desensitize';
export { assignmentContract } from './assignment';
export { checkContract, checkProps } from './check';
export { statContract } from './stat';
export { interLineContract } from './inter-line';
export { crossTableContract } from './cross-table';
export { sortContract } from './sort';
export { sortAsTreeContract } from './sort-as-tree';
export { toTreeContract } from './to-tree';
export { joinContract } from './join';
export { unionContract } from './union';
export { intersectContract } from './intersect';
export { minusContract } from './minus';
export { compareContract } from './compare';
export { scriptContract, scriptProps } from './script';
export { encryptContract } from './encrypt';
export { decipherContract } from './decipher';
export { signatureContract } from './signature';
export { esQueryContract } from './es-query';
export { esWriteContract } from './es-write';
export { redisReadContract } from './redis-read';
export { redisWriteContract } from './redis-write';
export { excelInContract } from './excel-in';
export { excelOutContract } from './excel-out';
export { zipContract } from './zip';
export { reportContract } from './report';
export { markShadeContract } from './mark-shade';
export { qrCodeContract } from './qr-code';
export { fileLoadContract } from './file-load';
export { fileSaveContract } from './file-save';
export { fileDeleteContract } from './file-delete';
export { fileAuthContract } from './file-auth';
export { chartImageContract } from './chart-image';
export { toPdfContract } from './to-pdf';
export { ftpUploadContract } from './ftp-upload';
export { ftpDownloadContract } from './ftp-download';
export { fileCheckContract } from './file-check';
export { fileMergeContract } from './file-merge';
export { csvReadContract } from './csv-read';
export { csvWriteContract } from './csv-write';
export { objReadContract } from './obj-read';
export { objWriteContract } from './obj-write';
export { sqliteOutContract } from './sqlite-out';
export { sqliteInContract } from './sqlite-in';
export { createFlowContract } from './create-flow';
export { submitFlowContract } from './submit-flow';
export { taskListContract } from './task-list';
export { taskManagerContract } from './task-manager';
export { flowRuntimeContract } from './flow-runtime';
export { flowStatusContract } from './flow-status';
export { flowDispatchContract } from './flow-dispatch';
export { unitFilterContract } from './unit-filter';
export { userFilterContract } from './user-filter';
export { userManagerContract } from './user-manager';
export { unitManagerContract } from './unit-manager';
export { userRoleMContract } from './user-role-m';
export { userUnitMContract } from './user-unit-m';
export { userRoleQContract } from './user-role-q';
export { userUnitQContract } from './user-unit-q';
export { dictionaryContract } from './dictionary';
export { noticeContract } from './notice';
export { logWriteContract } from './log-write';
export { logQueryContract } from './log-query';
export { serialNumberContract } from './serial-number';
export { sessionDataContract } from './session-data';
export { workCalendarContract } from './work-calendar';

export const gatewayNodeContracts: GatewayNodeContract[] = [
  startContract,
  endContract,
  dataDefinitionContract,
  metadataContract,
  sqlQueryContract,
  branchContract,
  loopStartContract,
  loopEndContract,
  loopBreakContract,
  loopContinueContract,
  queryContract,
  updateContract,
  sqlRunContract,
  sqlWriteContract,
  commitContract,
  httpContract,
  callModuleContract,
  defineDataContract,
  mapContract,
  filterContract,
  appendContract,
  desensitizeContract,
  assignmentContract,
  checkContract,
  statContract,
  interLineContract,
  crossTableContract,
  sortContract,
  sortAsTreeContract,
  toTreeContract,
  joinContract,
  unionContract,
  intersectContract,
  minusContract,
  compareContract,
  scriptContract,
  encryptContract,
  decipherContract,
  signatureContract,
  esQueryContract,
  esWriteContract,
  redisReadContract,
  redisWriteContract,
  excelInContract,
  excelOutContract,
  zipContract,
  reportContract,
  markShadeContract,
  qrCodeContract,
  fileLoadContract,
  fileSaveContract,
  fileDeleteContract,
  fileAuthContract,
  chartImageContract,
  toPdfContract,
  ftpUploadContract,
  ftpDownloadContract,
  fileCheckContract,
  fileMergeContract,
  csvReadContract,
  csvWriteContract,
  objReadContract,
  objWriteContract,
  sqliteOutContract,
  sqliteInContract,
  createFlowContract,
  submitFlowContract,
  taskListContract,
  taskManagerContract,
  flowRuntimeContract,
  flowStatusContract,
  flowDispatchContract,
  unitFilterContract,
  userFilterContract,
  userManagerContract,
  unitManagerContract,
  userRoleMContract,
  userUnitMContract,
  userRoleQContract,
  userUnitQContract,
  dictionaryContract,
  noticeContract,
  logWriteContract,
  logQueryContract,
  serialNumberContract,
  sessionDataContract,
  workCalendarContract,
];

const gatewayFocusedProps: Partial<Record<GatewayComponentType, ContractProps>> = {
  'Gateway.Start': startProps,
  'Gateway.End': endProps,
  'Gateway.DataDefinition': dataDefinitionProps,
  'Gateway.SqlQuery': sqlQueryProps,
  'Gateway.Branch': branchProps,
  'Gateway.LoopStart': loopStartProps,
  'Gateway.LoopBreak': loopBreakProps,
  'Gateway.LoopContinue': loopContinueProps,
  'Gateway.Query': queryProps,
  'Gateway.Update': updateProps,
  'Gateway.SqlRun': sqlRunProps,
  'Gateway.CallModule': callModuleProps,
  'Gateway.DefineData': defineDataProps,
  'Gateway.Filter': filterProps,
  'Gateway.Append': appendProps,
  'Gateway.Check': checkProps,
  'Gateway.Script': scriptProps,
};

export function getFocusedProps(componentType: GatewayComponentType): ContractProps {
  return defineContractProps(gatewayFocusedProps[componentType]);
}
