import { basicDataMigrationContract, basicDataMigrationProps } from './basic-data-migration';
import { type ContractProps, defineContractProps } from '../../../types/contract';
import type { GatewayComponentType, GatewayNodeContract } from '../shared';
import { startContract, startProps } from './start';
import { endContract, endProps } from './end';
import { sqlQueryContract, sqlQueryProps } from './sql-query';
import { branchContract, branchProps } from './branch';
import { loopStartContract, loopStartProps } from './loop-start';
import { loopEndContract, loopEndProps } from './loop-end';
import { loopBreakContract, loopBreakProps } from './loop-break';
import { loopContinueContract, loopContinueProps } from './loop-continue';
import { queryContract, queryProps } from './query';
import { updateContract, updateProps } from './update';
import { sqlRunContract, sqlRunProps } from './sql-run';
import { sqlAnalyzeContract, sqlAnalyzeProps } from './sql-analyze';
import { schemaInspectContract, schemaInspectProps } from './schema-inspect';
import { recordMatchContract, recordMatchProps } from './record-match';
import { jobContextContract, jobContextProps } from './job-context';
import { jobSubmitContract, jobSubmitProps } from './job-submit';
import { jobDependencyContract, jobDependencyProps } from './job-dependency';
import { jobRunQueryContract, jobRunQueryProps } from './job-run-query';
import { jobRunControlContract, jobRunControlProps } from './job-run-control';
import { sqlWriteContract, sqlWriteProps } from './sql-write';
import { commitContract, commitProps } from './commit';
import { httpContract, httpProps } from './http';
import { htmlParseContract, htmlParseProps } from './html-parse';
import { callModuleContract, callModuleProps } from './call-module';
import { defineDataContract, defineDataProps } from './define-data';
import { mapContract, mapProps } from './map';
import { filterContract, filterProps } from './filter';
import { appendContract, appendProps } from './append';
import { desensitizeContract, desensitizeProps } from './desensitize';
import { assignmentContract, assignmentProps } from './assignment';
import { checkContract, checkProps } from './check';
import { statContract, statProps } from './stat';
import { interLineContract, interLineProps } from './inter-line';
import { crossTableContract, crossTableProps } from './cross-table';
import { sortContract, sortProps } from './sort';
import { sortAsTreeContract, sortAsTreeProps } from './sort-as-tree';
import { toTreeContract, toTreeProps } from './to-tree';
import { joinContract, joinProps } from './join';
import { unionContract, unionProps } from './union';
import { intersectContract, intersectProps } from './intersect';
import { minusContract, minusProps } from './minus';
import { compareContract, compareProps } from './compare';
import { scriptContract, scriptProps } from './script';
import { encryptContract, encryptProps } from './encrypt';
import { decipherContract, decipherProps } from './decipher';
import { signatureContract, signatureProps } from './signature';
import { esQueryContract, esQueryProps } from './es-query';
import { esWriteContract, esWriteProps } from './es-write';
import { redisReadContract, redisReadProps } from './redis-read';
import { redisWriteContract, redisWriteProps } from './redis-write';
import { excelInContract, excelInProps } from './excel-in';
import { excelOutContract, excelOutProps } from './excel-out';
import { zipContract, zipProps } from './zip';
import { reportContract, reportProps } from './report';
import { markShadeContract, markShadeProps } from './mark-shade';
import { qrCodeContract, qrCodeProps } from './qr-code';
import { fileLoadContract, fileLoadProps } from './file-load';
import { fileSaveContract, fileSaveProps } from './file-save';
import { fileDeleteContract, fileDeleteProps } from './file-delete';
import { fileAuthContract, fileAuthProps } from './file-auth';
import { chartImageContract, chartImageProps } from './chart-image';
import { toPdfContract, toPdfProps } from './to-pdf';
import { ftpUploadContract, ftpUploadProps } from './ftp-upload';
import { ftpDownloadContract, ftpDownloadProps } from './ftp-download';
import { fileCheckContract, fileCheckProps } from './file-check';
import { fileMergeContract, fileMergeProps } from './file-merge';
import { csvReadContract, csvReadProps } from './csv-read';
import { csvWriteContract, csvWriteProps } from './csv-write';
import { objReadContract, objReadProps } from './obj-read';
import { objWriteContract, objWriteProps } from './obj-write';
import { sqliteOutContract, sqliteOutProps } from './sqlite-out';
import { sqliteInContract, sqliteInProps } from './sqlite-in';
import { createFlowContract, createFlowProps } from './create-flow';
import { submitFlowContract, submitFlowProps } from './submit-flow';
import { taskListContract, taskListProps } from './task-list';
import { taskManagerContract, taskManagerProps } from './task-manager';
import { flowRuntimeContract, flowRuntimeProps } from './flow-runtime';
import { flowStatusContract, flowStatusProps } from './flow-status';
import { flowDispatchContract, flowDispatchProps } from './flow-dispatch';
import { flowScriptContract, flowScriptProps } from './flow-script';
import { flowQueryContract, flowQueryProps } from './flow-query';
import { flowStatsContract, flowStatsProps } from './flow-stats';
import { flowViewContract, flowViewProps } from './flow-view';
import { unitFilterContract, unitFilterProps } from './unit-filter';
import { userFilterContract, userFilterProps } from './user-filter';
import { userManagerContract, userManagerProps } from './user-manager';
import { unitManagerContract, unitManagerProps } from './unit-manager';
import { userRoleMContract, userRoleMProps } from './user-role-m';
import { userUnitMContract, userUnitMProps } from './user-unit-m';
import { userRoleQContract, userRoleQProps } from './user-role-q';
import { userUnitQContract, userUnitQProps } from './user-unit-q';
import { dictionaryContract, dictionaryProps } from './dictionary';
import { noticeContract, noticeProps } from './notice';
import { logWriteContract, logWriteProps } from './log-write';
import { logQueryContract, logQueryProps } from './log-query';
import { serialNumberContract, serialNumberProps } from './serial-number';
import { sessionDataContract, sessionDataProps } from './session-data';
import { workCalendarContract, workCalendarProps } from './work-calendar';

export { startContract, startProps } from './start';
export { endContract, endProps } from './end';
export { sqlQueryContract, sqlQueryProps } from './sql-query';
export { branchContract, branchProps } from './branch';
export { loopStartContract, loopStartProps } from './loop-start';
export { loopEndContract, loopEndProps } from './loop-end';
export { loopBreakContract, loopBreakProps } from './loop-break';
export { loopContinueContract, loopContinueProps } from './loop-continue';
export { queryContract, queryProps } from './query';
export { updateContract, updateProps } from './update';
export { sqlRunContract, sqlRunProps } from './sql-run';
export { sqlAnalyzeContract, sqlAnalyzeProps } from './sql-analyze';
export { schemaInspectContract, schemaInspectProps } from './schema-inspect';
export { recordMatchContract, recordMatchProps } from './record-match';
export { jobContextContract, jobContextProps } from './job-context';
export { jobSubmitContract, jobSubmitProps } from './job-submit';
export { jobDependencyContract, jobDependencyProps } from './job-dependency';
export { jobRunQueryContract, jobRunQueryProps } from './job-run-query';
export { jobRunControlContract, jobRunControlProps } from './job-run-control';
export { sqlWriteContract, sqlWriteProps } from './sql-write';
export { commitContract, commitProps } from './commit';
export { httpContract, httpProps } from './http';
export { htmlParseContract, htmlParseProps } from './html-parse';
export { callModuleContract, callModuleProps } from './call-module';
export { defineDataContract, defineDataProps } from './define-data';
export { mapContract, mapProps } from './map';
export { filterContract, filterProps } from './filter';
export { appendContract, appendProps } from './append';
export { desensitizeContract, desensitizeProps } from './desensitize';
export { assignmentContract, assignmentProps } from './assignment';
export { checkContract, checkProps } from './check';
export { statContract, statProps } from './stat';
export { interLineContract, interLineProps } from './inter-line';
export { crossTableContract, crossTableProps } from './cross-table';
export { sortContract, sortProps } from './sort';
export { sortAsTreeContract, sortAsTreeProps } from './sort-as-tree';
export { toTreeContract, toTreeProps } from './to-tree';
export { joinContract, joinProps } from './join';
export { unionContract, unionProps } from './union';
export { intersectContract, intersectProps } from './intersect';
export { minusContract, minusProps } from './minus';
export { compareContract, compareProps } from './compare';
export { scriptContract, scriptProps } from './script';
export { encryptContract, encryptProps } from './encrypt';
export { decipherContract, decipherProps } from './decipher';
export { signatureContract, signatureProps } from './signature';
export { esQueryContract, esQueryProps } from './es-query';
export { esWriteContract, esWriteProps } from './es-write';
export { redisReadContract, redisReadProps } from './redis-read';
export { redisWriteContract, redisWriteProps } from './redis-write';
export { excelInContract, excelInProps } from './excel-in';
export { excelOutContract, excelOutProps } from './excel-out';
export { zipContract, zipProps } from './zip';
export { reportContract, reportProps } from './report';
export { markShadeContract, markShadeProps } from './mark-shade';
export { qrCodeContract, qrCodeProps } from './qr-code';
export { fileLoadContract, fileLoadProps } from './file-load';
export { fileSaveContract, fileSaveProps } from './file-save';
export { fileDeleteContract, fileDeleteProps } from './file-delete';
export { fileAuthContract, fileAuthProps } from './file-auth';
export { chartImageContract, chartImageProps } from './chart-image';
export { toPdfContract, toPdfProps } from './to-pdf';
export { ftpUploadContract, ftpUploadProps } from './ftp-upload';
export { ftpDownloadContract, ftpDownloadProps } from './ftp-download';
export { fileCheckContract, fileCheckProps } from './file-check';
export { fileMergeContract, fileMergeProps } from './file-merge';
export { csvReadContract, csvReadProps } from './csv-read';
export { csvWriteContract, csvWriteProps } from './csv-write';
export { objReadContract, objReadProps } from './obj-read';
export { objWriteContract, objWriteProps } from './obj-write';
export { sqliteOutContract, sqliteOutProps } from './sqlite-out';
export { sqliteInContract, sqliteInProps } from './sqlite-in';
export { createFlowContract, createFlowProps } from './create-flow';
export { submitFlowContract, submitFlowProps } from './submit-flow';
export { taskListContract, taskListProps } from './task-list';
export { taskManagerContract, taskManagerProps } from './task-manager';
export { flowRuntimeContract, flowRuntimeProps } from './flow-runtime';
export { flowStatusContract, flowStatusProps } from './flow-status';
export { flowDispatchContract, flowDispatchProps } from './flow-dispatch';
export { flowScriptContract, flowScriptProps } from './flow-script';
export { flowQueryContract, flowQueryProps } from './flow-query';
export { flowStatsContract, flowStatsProps } from './flow-stats';
export { flowViewContract, flowViewProps } from './flow-view';
export { unitFilterContract, unitFilterProps } from './unit-filter';
export { userFilterContract, userFilterProps } from './user-filter';
export { userManagerContract, userManagerProps } from './user-manager';
export { unitManagerContract, unitManagerProps } from './unit-manager';
export { userRoleMContract, userRoleMProps } from './user-role-m';
export { userUnitMContract, userUnitMProps } from './user-unit-m';
export { userRoleQContract, userRoleQProps } from './user-role-q';
export { userUnitQContract, userUnitQProps } from './user-unit-q';
export { dictionaryContract, dictionaryProps } from './dictionary';
export { noticeContract, noticeProps } from './notice';
export { logWriteContract, logWriteProps } from './log-write';
export { logQueryContract, logQueryProps } from './log-query';
export { serialNumberContract, serialNumberProps } from './serial-number';
export { sessionDataContract, sessionDataProps } from './session-data';
export { workCalendarContract, workCalendarProps } from './work-calendar';

export const gatewayNodeContracts: GatewayNodeContract[] = [
  startContract,
  endContract,
  sqlQueryContract,
  branchContract,
  loopStartContract,
  loopEndContract,
  loopBreakContract,
  loopContinueContract,
  queryContract,
  updateContract,
  sqlRunContract,
  sqlAnalyzeContract,
  schemaInspectContract,
  recordMatchContract,
  jobContextContract,
  jobSubmitContract,
  jobDependencyContract,
  jobRunQueryContract,
  jobRunControlContract,
  sqlWriteContract,
  commitContract,
  httpContract,
  htmlParseContract,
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
  flowScriptContract,
  flowQueryContract,
  flowStatsContract,
  flowViewContract,
  unitFilterContract,
  userFilterContract,
  userManagerContract,
  unitManagerContract,
  userRoleMContract,
  userUnitMContract,
  userRoleQContract,
  basicDataMigrationContract,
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
  'Gateway.SqlQuery': sqlQueryProps,
  'Gateway.Branch': branchProps,
  'Gateway.LoopStart': loopStartProps,
  'Gateway.LoopEnd': loopEndProps,
  'Gateway.LoopBreak': loopBreakProps,
  'Gateway.LoopContinue': loopContinueProps,
  'Gateway.Query': queryProps,
  'Gateway.Update': updateProps,
  'Gateway.SqlRun': sqlRunProps,
  'Gateway.SqlAnalyze': sqlAnalyzeProps,
  'Gateway.SchemaInspect': schemaInspectProps,
  'Gateway.RecordMatch': recordMatchProps,
  'Gateway.JobContext': jobContextProps,
  'Gateway.JobSubmit': jobSubmitProps,
  'Gateway.JobDependency': jobDependencyProps,
  'Gateway.JobRunQuery': jobRunQueryProps,
  'Gateway.JobRunControl': jobRunControlProps,
  'Gateway.SqlWrite': sqlWriteProps,
  'Gateway.Commit': commitProps,
  'Gateway.Http': httpProps,
  'Gateway.HtmlParse': htmlParseProps,
  'Gateway.CallModule': callModuleProps,
  'Gateway.DefineData': defineDataProps,
  'Gateway.Map': mapProps,
  'Gateway.Filter': filterProps,
  'Gateway.Append': appendProps,
  'Gateway.Desensitize': desensitizeProps,
  'Gateway.Assignment': assignmentProps,
  'Gateway.Check': checkProps,
  'Gateway.Stat': statProps,
  'Gateway.InterLine': interLineProps,
  'Gateway.CrossTable': crossTableProps,
  'Gateway.Sort': sortProps,
  'Gateway.SortAsTree': sortAsTreeProps,
  'Gateway.ToTree': toTreeProps,
  'Gateway.Join': joinProps,
  'Gateway.Union': unionProps,
  'Gateway.Intersect': intersectProps,
  'Gateway.Minus': minusProps,
  'Gateway.Compare': compareProps,
  'Gateway.Script': scriptProps,
  'Gateway.Encrypt': encryptProps,
  'Gateway.Decipher': decipherProps,
  'Gateway.Signature': signatureProps,
  'Gateway.EsQuery': esQueryProps,
  'Gateway.EsWrite': esWriteProps,
  'Gateway.RedisRead': redisReadProps,
  'Gateway.RedisWrite': redisWriteProps,
  'Gateway.ExcelIn': excelInProps,
  'Gateway.ExcelOut': excelOutProps,
  'Gateway.Zip': zipProps,
  'Gateway.Report': reportProps,
  'Gateway.MarkShade': markShadeProps,
  'Gateway.QrCode': qrCodeProps,
  'Gateway.FileLoad': fileLoadProps,
  'Gateway.FileSave': fileSaveProps,
  'Gateway.FileDelete': fileDeleteProps,
  'Gateway.FileAuth': fileAuthProps,
  'Gateway.ChartImage': chartImageProps,
  'Gateway.ToPdf': toPdfProps,
  'Gateway.FtpUpload': ftpUploadProps,
  'Gateway.FtpDownload': ftpDownloadProps,
  'Gateway.FileCheck': fileCheckProps,
  'Gateway.FileMerge': fileMergeProps,
  'Gateway.CsvRead': csvReadProps,
  'Gateway.CsvWrite': csvWriteProps,
  'Gateway.ObjRead': objReadProps,
  'Gateway.ObjWrite': objWriteProps,
  'Gateway.SqliteOut': sqliteOutProps,
  'Gateway.SqliteIn': sqliteInProps,
  'Gateway.CreateFlow': createFlowProps,
  'Gateway.SubmitFlow': submitFlowProps,
  'Gateway.TaskList': taskListProps,
  'Gateway.TaskManager': taskManagerProps,
  'Gateway.FlowRuntime': flowRuntimeProps,
  'Gateway.FlowStatus': flowStatusProps,
  'Gateway.FlowDispatch': flowDispatchProps,
  'Gateway.FlowScript': flowScriptProps,
  'Gateway.FlowQuery': flowQueryProps,
  'Gateway.FlowStats': flowStatsProps,
  'Gateway.FlowView': flowViewProps,
  'Gateway.UnitFilter': unitFilterProps,
  'Gateway.UserFilter': userFilterProps,
  'Gateway.UserManager': userManagerProps,
  'Gateway.UnitManager': unitManagerProps,
  'Gateway.UserRoleM': userRoleMProps,
  'Gateway.UserUnitM': userUnitMProps,
  'Gateway.UserRoleQ': userRoleQProps,
  'Gateway.BasicDataMigration': basicDataMigrationProps,
  'Gateway.UserUnitQ': userUnitQProps,
  'Gateway.Dictionary': dictionaryProps,
  'Gateway.Notice': noticeProps,
  'Gateway.LogWrite': logWriteProps,
  'Gateway.LogQuery': logQueryProps,
  'Gateway.SerialNumber': serialNumberProps,
  'Gateway.SessionData': sessionDataProps,
  'Gateway.WorkCalendar': workCalendarProps,
};

export function getFocusedProps(componentType: GatewayComponentType): ContractProps {
  return defineContractProps(gatewayFocusedProps[componentType]);
}

export { basicDataMigrationContract, basicDataMigrationProps } from './basic-data-migration';
