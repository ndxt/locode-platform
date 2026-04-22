import { mergeGatewayNodeProps } from './shared';
import { startContract, endContract, dataDefinitionContract, metadataContract, httpContract, callModuleContract, } from './endpoints';
import { sqlQueryContract, queryContract, updateContract, sqlRunContract, sqlWriteContract, commitContract, esQueryContract, esWriteContract, redisReadContract, redisWriteContract, } from './database';
import { loopStartContract, loopEndContract, loopBreakContract, loopContinueContract, } from './loop';
import { branchContract, defineDataContract, mapContract, filterContract, appendContract, desensitizeContract, assignmentContract, checkContract, statContract, interLineContract, crossTableContract, sortContract, sortAsTreeContract, toTreeContract, joinContract, unionContract, intersectContract, minusContract, compareContract, scriptContract, encryptContract, decipherContract, signatureContract, } from './data-processing';
import { excelInContract, excelOutContract, zipContract, reportContract, markShadeContract, qrCodeContract, fileLoadContract, fileSaveContract, fileDeleteContract, fileAuthContract, chartImageContract, toPdfContract, ftpUploadContract, ftpDownloadContract, fileCheckContract, fileMergeContract, csvReadContract, csvWriteContract, objReadContract, objWriteContract, sqliteOutContract, sqliteInContract, } from './file';
import { createFlowContract, submitFlowContract, taskListContract, taskManagerContract, flowRuntimeContract, flowStatusContract, flowDispatchContract, } from './workflow';
import { unitFilterContract, userFilterContract, userManagerContract, unitManagerContract, userRoleMContract, userUnitMContract, userRoleQContract, userUnitQContract, dictionaryContract, noticeContract, logWriteContract, logQueryContract, serialNumberContract, sessionDataContract, workCalendarContract, } from './system';
export * from './shared';
export const gatewayContracts = [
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
].map((contract) => ({
    ...contract,
    props: mergeGatewayNodeProps(contract.props),
}));
/** Quick lookup by componentType */
export const gatewayContractMap = Object.fromEntries(gatewayContracts.map((contract) => [contract.componentType, contract]));
/** Quick lookup by runtime kind (e.g. 'start', 'sql-query') */
export const gatewayContractByKind = Object.fromEntries(gatewayContracts.map((contract) => [contract.nodeType, contract]));
/** Get gateway contract by componentType */
export function getGatewayContract(componentType) {
    return gatewayContractMap[componentType];
}
/** Get gateway contract by runtime kind */
export function getGatewayContractByKind(kind) {
    return gatewayContractByKind[kind];
}
