# Deprecated/Unused Functions

Generated: 2026-02-10 15:52:04

Notes: This list is based on static method-name searches in *.java files in this repo. 
It does not account for reflection, framework wiring, or external callers.
If any overload of a method name is called, other overloads with the same name are treated as used.

## DAO Classes

### locode-platform-core/src/main/java/net/locode/platform/application/dao/ApplicationInfoDao.java (ApplicationInfoDao)
- HashMap
- countApplicationByTopUnit
- countObjectByProperties
- listApplicationInfoByUnit

### locode-platform-core/src/main/java/net/locode/platform/application/dao/ApplicationResourcesDao.java (ApplicationResourcesDao)
- listResourceApps
- mergeApplicationResource

### locode-platform-core/src/main/java/net/locode/platform/application/dao/HistoryVersionDao.java (HistoryVersionDao)
- deleteHistoryVersion
- getHistoryVersion
- listHistoryVersions

### locode-platform-core/src/main/java/net/locode/platform/application/dao/ModuleInfoDao.java (ModuleInfoDao)
- buildSelectSqlWithFields
- deleteModule
- findApplicationId
- findSimilarModule
- getCommonModule
- getModuleRequirementDesc
- getModuleTableDesignJson
- getObjectByProperties
- listModulesByApp
- listModulesWithDesignByApp
- saveModuleInfo
- sortAsTree
- updateModuleInfo
- updateModuleRequirementDesc
- updateModuleTableDesignJson
- updateSourceId

### locode-platform-core/src/main/java/net/locode/platform/dde/dao/CallApiLogDao.java (CallApiLogDao)
- ArrayList
- CallApiLogDetails
- atZone
- computeIfPresent
- deleteLogById
- docCount
- fetchClient
- getDocumentById
- getLog
- getLogWithDetail
- keyAsString
- listLogsByProperties
- obtainIndexer
- obtainSearcher
- ofPattern
- saveLog
- saveLogDetails
- setDetailLogs
- setErrorPieces
- setLogId
- setLogInfo
- setLogType
- setOptNodeId
- setRunBeginTime
- setRunEndTime
- setStepNo
- setSuccessPieces
- setTaskId
- setTotalRows
- statApiCallSum
- statApiEfficiency
- statCallSumByOs
- statTopTask
- toEpochMilli
- withNano
- withZoneSameInstant

### locode-platform-core/src/main/java/net/locode/platform/dde/dao/OptApiDraftDao.java (OptApiDraftDao)
- buildSelectSqlWithFields
- findApplicationId
- findSimilarApi
- getApiIdByUrl
- listApiWithDefByApplicationId
- listApiWithDefByModuleId
- listApisByModuleId
- moveToRecycleBin
- recoverFromRecycleBin
- updateApiDocument
- updateSourceId
- updateSourceIdByModule

### locode-platform-core/src/main/java/net/locode/platform/dde/dao/OptApiInfoDao.java (OptApiInfoDao)
- HashMap
- buildSelectSqlWithFields
- getApiDocument
- getApiPublishTime
- jsonObject
- listApiWithDefByApplicationId
- listApiWithDefByModuleId
- listApiWithRoute
- listObjectsByNamedSqlAsJson
- mapOptApiName
- moveToRecycleBin
- recoverFromRecycleBin
- updateApiDocument
- updateSourceId
- updateSourceIdByModule

### locode-platform-core/src/main/java/net/locode/platform/dde/dao/OptDataScopeDao.java (OptDataScopeDao)
- ArrayList
- listDataScopeFilters
- listObjectsByNamedSql

### locode-platform-core/src/main/java/net/locode/platform/dde/dao/RolePowerDao.java (RolePowerDao)
- HashSet
- deleteRolePowersByRole
- listApiIdsByRoleCodesAndAppId
- listObjectsByNamedSql
- listRolePowerScopeByApiId

### locode-platform-core/src/main/java/net/locode/platform/file/dao/FileFolderInfoDao.java (FileFolderInfoDao)
- ArrayList

### locode-platform-core/src/main/java/net/locode/platform/file/dao/FileInfoDao.java (FileInfoDao)
- countFileByMd5
- fetchFileInfoByContent
- getObjectByProperties
- isFileIdExists
- listFilesByLibraryAndCatalogAB

### locode-platform-core/src/main/java/net/locode/platform/file/dao/FileStoreInfoDao.java (FileStoreInfoDao)
- mergeFileStoreInfo
- setFileReferenceCount
- updateFileReferenceCount

### locode-platform-core/src/main/java/net/locode/platform/foundation/dao/OptFlowNoInfoDao.java (OptFlowNoInfoDao)
- deleteFlowNoById
- getFlowNoById
- saveNewOptFlowNoInfo
- updateOptFlowNoInfo

### locode-platform-core/src/main/java/net/locode/platform/foundation/dao/OptFlowNoPoolDao.java (OptFlowNoPoolDao)
- fetchFirstLsh
- getFlowNoPoolById
- listLshInPool
- listObjectsByPropertiesAsJson
- saveNewFlowNoPool

### locode-platform-core/src/main/java/net/locode/platform/foundation/dao/WorkCalendarDao.java (WorkCalendarDao)
- HashMap
- listWorkDays

### locode-platform-core/src/main/java/net/locode/platform/im/dao/ImGroupDao.java (ImGroupDao)
- deleteGroup
- getGroupById
- listGroupsByTopUnit
- listGroupsByUser
- null
- saveGroup
- searchGroupsByName

### locode-platform-core/src/main/java/net/locode/platform/im/dao/ImGroupMemberDao.java (ImGroupMemberDao)
- addGroupMember
- getGroupMember
- listGroupMemberUserCodes
- listGroupMembers
- listUserGroups
- null
- removeAllGroupMembers
- removeGroupMember
- updateLastReadTime

### locode-platform-core/src/main/java/net/locode/platform/im/dao/ImMessageDao.java (ImMessageDao)
- WHERE
- countUnreadGroupMessages
- countUnreadMessages
- getLastGroupMessage
- listGroupMessages
- listObjectsByFilterAsJson
- listUnreadMessages
- markGroupMessagesAsRead
- markMessagesAsRead
- null
- saveMessage
- updateMessageState

### locode-platform-core/src/main/java/net/locode/platform/im/dao/MsgPushDeviceDao.java (MsgPushDeviceDao)
- listUserActivityDevice
- mergeObject
- setLastActivityTime

### locode-platform-core/src/main/java/net/locode/platform/page/dao/PageDefineDao.java (PageDefineDao)
- buildSelectSqlWithFields
- listPageWithDefByModuleId
- listPagesByModuleId
- moveToRecycleBin
- recoverFromRecycleBin
- updateSourceId
- updateSourceIdByModule

### locode-platform-core/src/main/java/net/locode/platform/page/dao/PageDraftDao.java (PageDraftDao)
- buildSelectSqlWithFields
- findApplicationId
- findSimilarPage
- listPageWithDefByModuleId
- listPagesByModuleId
- moveToRecycleBin
- recoverFromRecycleBin
- updateSourceId
- updateSourceIdByModule

### locode-platform-core/src/main/java/net/locode/platform/pm/dao/HelpDocDao.java (HelpDocDao)
- countChildrenDocs
- deleteHelpDoc
- getHelpDoc
- getHelpDocFile
- listHelpDocsByApplication
- moveDocsOrder
- setDocFile
- updateDocOrder
- updateDocParent

### locode-platform-core/src/main/java/net/locode/platform/resource/dao/DataCatalogDao.java (DataCatalogDao)
- HashMap
- deleteCatalog
- findSimilarCatalog
- findTopUnit
- listCatalogByApp
- listCatalogByTenant
- updateSourceId

### locode-platform-core/src/main/java/net/locode/platform/resource/dao/DataCheckRuleDao.java (DataCheckRuleDao)
- findSimilarRule
- findTopUnit
- listRulesByTopUnitWithSystem
- updateSourceId

### locode-platform-core/src/main/java/net/locode/platform/resource/dao/DataDictionaryDao.java (DataDictionaryDao)
- compareTwoList
- mergeDictionaries
- updateDictionary

### locode-platform-core/src/main/java/net/locode/platform/resource/dao/I18nMessageDao.java (I18nMessageDao)
- deleteI18nMessage

### locode-platform-core/src/main/java/net/locode/platform/resource/dao/MetaRelationDao.java (MetaRelationDao)
- getObjectByProperties

### locode-platform-core/src/main/java/net/locode/platform/resource/dao/MetaTableDao.java (MetaTableDao)
- fetchObjectReference
- getMetaTableWithColumnsById
- getObjectByProperties
- listMetaTable
- listObjectsByParamsDriverSqlAsJson
- updateOrmConfigField

### locode-platform-core/src/main/java/net/locode/platform/resource/dao/ResourceInfoDao.java (ResourceInfoDao)
- HashMap
- countDataBase
- getMatchString
- getResourceInfoById
- listObjectsByFilterAsJson
- listObjectsByPropertiesAsJson
- listRelativeOppInfo
- listResourcesByTopUnit
- queryResourceAsJson

### locode-platform-core/src/main/java/net/locode/platform/resource/dao/RoleFormulaDao.java (RoleFormulaDao)
- HashMap
- findSimilarFormula
- findTopUnit
- getFormulaByCode
- getObjectByProperties
- listFormulasByTopUnit
- updateSourceId

### locode-platform-core/src/main/java/net/locode/platform/resource/dao/TableStructDao.java (TableStructDao)
- Lexer
- buildSelectSqlWithFields
- getAWord
- getTableByName
- listNeedPublishedTables
- statTables

### locode-platform-core/src/main/java/net/locode/platform/system/dao/LoginInfoDao.java (LoginInfoDao)
- closeAutoLogin
- fetchLoginInfo
- getObjectByProperties
- mergeObject
- setLoginTime
- updateLoginInfo

### locode-platform-core/src/main/java/net/locode/platform/system/dao/RoleInfoDao.java (RoleInfoDao)
- HashMap
- listAllRoleByApplication
- listAllRoleByTenant

### locode-platform-core/src/main/java/net/locode/platform/system/dao/TenantInfoDao.java (TenantInfoDao)
- listUserTenants

### locode-platform-core/src/main/java/net/locode/platform/system/dao/TenantUserDirectoryDao.java (TenantUserDirectoryDao)
- listLoginUserDirectory

### locode-platform-core/src/main/java/net/locode/platform/system/dao/UnitInfoDao.java (UnitInfoDao)
- HashMap
- countUnitByTopUnit
- getObjectByProperties
- getUnitByWord
- isExistsUnitByParentAndOrder
- isUniqueName
- listAllTopUnits
- listSubUnitsByUnitPath
- listUserTopUnits
- saveNewUnitInfo
- setUnitPath

### locode-platform-core/src/main/java/net/locode/platform/system/dao/UserAppSetUpDao.java (UserAppSetUpDao)
- UserAppSetUp
- getUserAppSetUpById
- getUserSetUp
- mergeObject
- saveUserAppSetUp
- setUserSetUp

### locode-platform-core/src/main/java/net/locode/platform/system/dao/UserBindInfoDao.java (UserBindInfoDao)
- getObjectByProperties

### locode-platform-core/src/main/java/net/locode/platform/system/dao/UserInfoDao.java (UserInfoDao)
- HashMap
- deleteUserById
- getObjectByProperties
- getUserByCode
- getUserByEmailId
- getUserByIdCardNo
- getUserByLoginName
- getUserByPhoneNumber
- getUserByUserWord
- isAnyOneExist
- listUsersByProperties
- listUsersByUnit
- saveUserInfo

### locode-platform-core/src/main/java/net/locode/platform/system/dao/UserRoleDao.java (UserRoleDao)
- HashMap
- deleteUserRoleById
- deleteUserRoleByRoleCode
- deleteUserRoleByUserCode
- getUserRoleById
- listRoleUsers
- listUserRoles

### locode-platform-core/src/main/java/net/locode/platform/system/dao/UserUnitDao.java (UserUnitDao)
- ArrayList
- HashMap
- countUserByTopUnit
- deleteUserUnitByUser
- listUnitUsersByUnitCode
- listUserTenantCodes
- querySubUserUnits
- setTotalRows

### locode-platform-core/src/main/java/net/locode/platform/system/dao/VerifyCodeDao.java (VerifyCodeDao)
- mergeObject
- saveVerifyCode
- setSendParams

### locode-platform-core/src/main/java/net/locode/platform/system/dao/WorkGroupDao.java (WorkGroupDao)
- deleteMember
- deleteUserFromTenant
- getMember
- listMemberByRole
- mergeObject
- setAuthParams
- setCreator

### locode-platform-core/src/main/java/net/locode/platform/workflow/dao/FlowEventDao.java (FlowEventDao)
- listEventForOpt

### locode-platform-core/src/main/java/net/locode/platform/workflow/dao/FlowInfoDao.java (FlowInfoDao)
- HashMap
- deleteFlowByCode
- findApplicationId
- findSimilarFlow
- getAllVersionFlowsByCode
- getFlowDefineById
- getFlowDefineWithReferencesById
- getLastVersionFlowByCode
- listFlowDraftByModule
- listFlowMapByModules
- listFlowViewByModule
- listFlowsByAppId
- listLastVersionFlowByModule
- listObjectsByNamedSqlAsJson
- moveToRecycleBin
- recoverFromRecycleBin
- updateSourceId
- updateSourceIdByModule

### locode-platform-core/src/main/java/net/locode/platform/workflow/dao/FlowInstanceDao.java (FlowInstanceDao)
- HashMap
- calcOtherSubflowSum
- countFlowInstances
- listAllFlowInstByOptTag
- listExpireFlowInstance
- listFlowInstByTimerStatus
- listObjectsByFilterAsJson
- listObjectsByNamedSqlAsJson
- listWarningFLowInstance
- updateFlowInstModuleInfo
- updateFlowInstModuleInfoAndUser
- updateFlowInstOptName
- updtFlowInstInfo
- updtFlowTimerStatus

### locode-platform-core/src/main/java/net/locode/platform/workflow/dao/FlowOrganizeDao.java (FlowOrganizeDao)
- HashMap
- deleteFlowOrganize
- deleteFlowOrganizeById
- getFlowOrganizeById
- listFlowOrganize

### locode-platform-core/src/main/java/net/locode/platform/workflow/dao/FlowRoleDefineDao.java (FlowRoleDefineDao)
- LinkedHashMap
- getFlowRoleByFlowId
- getFlowRoleById
- getRoleMapByFlowId
- getRoleMapByModuleId
- updateObjectWithNullField

### locode-platform-core/src/main/java/net/locode/platform/workflow/dao/FlowStageDao.java (FlowStageDao)
- getStageInstanceByCode
- listExpireStageInstance
- listWarningStageInstance
- updtStageTimerStatus

### locode-platform-core/src/main/java/net/locode/platform/workflow/dao/FlowStageDefineDao.java (FlowStageDefineDao)
- getObjectByProperties
- getStageDefineById

### locode-platform-core/src/main/java/net/locode/platform/workflow/dao/FlowTransitionDao.java (FlowTransitionDao)
- HashMap
- getNodeInputTrans
- getNodeTrans

### locode-platform-core/src/main/java/net/locode/platform/workflow/dao/FlowVariableDao.java (FlowVariableDao)
- ArrayList
- listFlowDefaultVariables
- listFlowVariables
- viewFlowVariablesByVarName

### locode-platform-core/src/main/java/net/locode/platform/workflow/dao/FlowVariableDefineDao.java (FlowVariableDefineDao)
- listOptVariableByFlowCode
- listOptVariableByModuleId
- saveNewVariableDefine

### locode-platform-core/src/main/java/net/locode/platform/workflow/dao/FlowWarningDao.java (FlowWarningDao)
- HashMap
- listFlowWarning
- listNeedNotifyWarning
- listObjectsByFilterAsJson

### locode-platform-core/src/main/java/net/locode/platform/workflow/dao/FlowWorkTeamDao.java (FlowWorkTeamDao)
- HashMap
- deleteFlowWorkTeam
- getFlowWorkTeamById

### locode-platform-core/src/main/java/net/locode/platform/workflow/dao/NodeInfoDao.java (NodeInfoDao)
- HashMap
- getNodeByNodeInstId
- listNodeByNodecode

### locode-platform-core/src/main/java/net/locode/platform/workflow/dao/NodeInstanceDao.java (NodeInstanceDao)
- HashMap
- countActiveTimerNodeByFlowStage
- listActiveTimerNodeByFlow
- listActiveTimerNodeByFlowStage
- listExpireNodeInstance
- listLastUpdateNodeInst
- listNeedSubmitSyncNodeInstance
- listNodeInstByState
- listNodeInstByTimerStatus
- listNodeInstances
- listObjectsByFilterAsJson
- listObjectsByNamedSqlAsJson
- listObjectsByParamsDriverSqlAsJson
- listWarningNodeInstance
- updateNodeStateById
- updtNodeInstParam
- updtNodeInstState
- updtNodeTimerStatus

### locode-platform-core/src/main/java/net/locode/platform/workflow/dao/RoleRelegateDao.java (RoleRelegateDao)
- HashMap
- addParam
- checkGrantee
- deleteOptRelegate
- listGranteeListByRank
- listObjectsByNamedSqlAsJson
- listRelegateListByUser
- mergeObject
- saveObject
- setRelegateId
- where

### locode-platform-core/src/main/java/net/locode/platform/workflow/dao/UserTaskListDao.java (UserTaskListDao)
- Lexer
- appendDynamicQueryParams
- buildGetCountSQLByReplaceFields
- doGetDBType
- findField
- findFieldByName
- getAWord
- getNodeTaskInfo
- group_concat
- listObjectsByNamedSqlAsJson
- listUserCompletedTask
- userCompleteTaskBaseSqlPart1

## Service Interfaces

### locode-platform-core/src/main/java/net/locode/platform/application/service/ApplicationManager.java (ApplicationManager)
- changeApplicationManager
- deleteApplication
- updateApplicationFrontendConfig
- updateApplicationInfo

### locode-platform-core/src/main/java/net/locode/platform/application/service/ApplicationResourcesManager.java (ApplicationResourcesManager)
- assertResourcePower
- deleteApplicationResource
- getApplicationStatistics
- listApplicationResources

### locode-platform-core/src/main/java/net/locode/platform/application/service/ApplicationVersionManager.java (ApplicationVersionManager)
- createVersionFromDraft
- createVersionFromPublished
- deleteVersion
- downloadVersion
- gitSync
- importVersionToDraft
- importVersionToPublished
- listVersions
- pullVersionFromGit
- uploadVersion

### locode-platform-core/src/main/java/net/locode/platform/application/service/ExchangeManager.java (ExchangeManager)
- exportApplicationInfo
- exportDataCheckRules
- exportDataDictionary
- exportFileFolders
- exportFileList
- exportFlowContextDefines
- exportFlowLastVersion
- exportMetaData
- exportOptApiInfosByModule
- exportPageDefinesByModule
- exportResourceInfo
- exportRoleFormulas
- importApplicationInfo
- importDataCheckRules
- importDataDictionaries
- importDataDictionary
- importFlowDefine
- importFlowDefines
- importMetaData
- importOptApiDraft
- importOptApiDrafts
- importPageDraft
- importPageDrafts
- importRoleFormulas
- importTableStruct
- updateModuleDesignDoc

### locode-platform-core/src/main/java/net/locode/platform/application/service/GitRepoManager.java (GitRepoManager)
- buildLocalRepoPath
- checkoutCommit
- cloneLocalRepository

### locode-platform-core/src/main/java/net/locode/platform/application/service/HistoryManager.java (HistoryManager)
- deleteHistoryVersion
- getHistoryVersion
- listHistoryVersions

### locode-platform-core/src/main/java/net/locode/platform/application/service/ModuleManager.java (ModuleManager)
- deleteModule
- getModuleRequirementDesc
- getModuleTableDesignJson
- listModulesByApp
- updateModuleInfo
- updateModuleRequirementDesc
- updateModuleTableDesignJson

### locode-platform-core/src/main/java/net/locode/platform/dde/service/ApiDocumentManager.java (ApiDocumentManager)
- getApiDocument
- updateApiDocument

### locode-platform-core/src/main/java/net/locode/platform/dde/service/OptApiInfoManager.java (OptApiInfoManager)
- getApiPublishTime
- getOptApiDraft
- listOptApiDrafts
- listOptApiDraftsByModule
- moveToRecycleBin
- recoverFromRecycleBin
- saveOptApiDraft

### locode-platform-core/src/main/java/net/locode/platform/dde/service/OptDataScopeManager.java (OptDataScopeManager)
- deleteOptDataScope
- listOptDataScopesByModule

### locode-platform-core/src/main/java/net/locode/platform/dde/service/TaskLogManager.java (TaskLogManager)
- deleteTaskLogById
- getLog
- getLogWithDetail
- listTaskLog
- saveTaskLog
- statApiCallSumByApplication
- statApiCallSumByTask
- statApiCallSumByTopUnit
- statApiEfficiency
- statTopActive
- statTopFailed

### locode-platform-core/src/main/java/net/locode/platform/file/service/FileManager.java (FileManager)
- checkWebAccessFilePower
- createFileLibraryInfo
- deleteFileFolder
- deleteFileLibrary
- getExistFolderByPath
- getFileFolderInfoById
- getFileStoreInfoById
- getFolderByPathNoExistCreate
- increaseFileStoreReference
- listFilesByFolderId
- listSubFoldersByFolderId
- makePreviewFile
- saveFileFolderInfo
- saveFileInfo
- saveFileStoreInfo
- updateFileFolderInfo
- updateFileLibraryInfo
- writeDownloadFileLog

### locode-platform-core/src/main/java/net/locode/platform/foundation/service/OptFlowNoInfoManager.java (OptFlowNoInfoManager)
- assignNextLsh
- assignNextLshBaseDay
- assignNextLshBaseMonth
- assignNextLshBaseWeek
- assignNextLshBaseYear
- createUtilDate
- listLshBaseDayInPool
- listLshBaseMonthInPool
- listLshBaseWeekInPool
- listLshBaseYearInPool
- listLshInPool
- newNextLsh
- newNextLshBaseDay
- newNextLshBaseMonth
- newNextLshBaseWeek
- newNextLshBaseYear
- recordNextLsh
- recordNextLshBaseDay
- recordNextLshBaseMonth
- recordNextLshBaseWeek
- recordNextLshBaseYear
- releaseLsh
- releaseLshBaseDay
- releaseLshBaseMonth
- releaseLshBaseWeek
- releaseLshBaseYear
- reserveLsh
- viewNextLsh
- viewNextLshBaseDay
- viewNextLshBaseMonth
- viewNextLshBaseWeek
- viewNextLshBaseYear

### locode-platform-core/src/main/java/net/locode/platform/foundation/service/SystemNoticeManager.java (SystemNoticeManager)
- deleteSystemNotice
- getSystemNoticeById
- saveSystemNotice
- updateNoticeStatus

### locode-platform-core/src/main/java/net/locode/platform/foundation/service/WorkCalendarManager.java (WorkCalendarManager)
- calcHolidays
- calcWorkDays
- isWorkDay
- listWorkDays
- mergeWorkDay
- rangeHolidays
- rangeWorkDays

### locode-platform-core/src/main/java/net/locode/platform/im/service/ImGroupManager.java (ImGroupManager)
- addGroupMember
- addGroupMembers
- deleteGroup
- getGroupById
- getGroupMember
- leaveGroup
- listGroupMemberUserCodes
- listGroupMembers
- listUserGroups
- removeGroupMember

### locode-platform-core/src/main/java/net/locode/platform/im/service/ImMessageManager.java (ImMessageManager)
- countUnreadGroupMessages
- countUnreadMessages
- getLastGroupMessage
- getMessageById
- listGroupMessages
- listUnreadMessages
- markGroupMessagesAsRead
- markMessageAsRead
- sendChatMessage
- sendGroupMessage
- sendSystemMessage

### locode-platform-core/src/main/java/net/locode/platform/im/service/ImMessageSender.java (ImMessageSender)
- sendChatMessage
- sendGroupMessage

### locode-platform-core/src/main/java/net/locode/platform/page/service/PageDefineManager.java (PageDefineManager)
- getPageDefine
- getPageDraft
- listPageDrafts
- listPageDraftsByModule
- moveToRecycleBin
- publishPageDraft
- recoverFromRecycleBin
- savePageDraft

### locode-platform-core/src/main/java/net/locode/platform/pm/service/HelpDocManager.java (HelpDocManager)
- deleteHelpDoc
- fullSearch
- getDocTree
- getHelpDoc

### locode-platform-core/src/main/java/net/locode/platform/resource/service/DataCheckRuleManager.java (DataCheckRuleManager)
- listRulesByFilter
- listRulesByIds
- listRulesByTopUnitWithSystem

### locode-platform-core/src/main/java/net/locode/platform/resource/service/DictionaryManager.java (DictionaryManager)
- getCatalogIncludeDataPiece
- getDataCatalog
- listDataCatalogs
- saveNewDataCatalog
- updateDataCatalog
- updateDataDictionaryPiece

### locode-platform-core/src/main/java/net/locode/platform/resource/service/I18nMessageManager.java (I18nMessageManager)
- deleteI18nMessage
- listI18nMessages

### locode-platform-core/src/main/java/net/locode/platform/resource/service/MetaDataCache.java (MetaDataCache)
- getTableInfo
- getTableInfoAll
- getTableInfoWithParents
- getTableInfoWithRelations

### locode-platform-core/src/main/java/net/locode/platform/resource/service/MetaDataManager.java (MetaDataManager)
- createRelation
- getDatabaseInfo
- getMetaColumn
- getMetaRelationById
- getMetaRelationByName
- getMetaTable
- getMetaTableCascade
- getMetaTableWithRelations
- importRelationFromTableStore
- listAllMetaTables
- listAllMetaTablesWithDetail
- listDatabase
- listMetaColumns
- listMetaRelation
- listMetaTables
- listRealTablesWithoutColumn
- saveRelations
- searchMateTable
- syncDb
- syncSingleTable
- updateMetaColumn
- updateMetaTable

### locode-platform-core/src/main/java/net/locode/platform/resource/service/MetaObjectService.java (MetaObjectService)
- fetchColumnRefData
- fetchObjectParentAndChildren
- getObjectWithChildren
- makeNewObject
- mergeObjectWithChildren
- pageQueryDatas
- pageQueryObjects
- paramDriverPageQueryObjects
- queryDatas
- saveObject
- saveObjectWithChildren
- softDeleteObjectWithChildren
- updateObjectFields
- updateObjectWithChildren
- updateObjectWithChildrenCheckVersion

### locode-platform-core/src/main/java/net/locode/platform/resource/service/ResourceInfoManager.java (ResourceInfoManager)
- deleteResource
- updateResource

### locode-platform-core/src/main/java/net/locode/platform/resource/service/RoleFormulaManager.java (RoleFormulaManager)
- deleteRoleFormulaByCode
- listAllUserInfo
- listUserInfo
- saveRoleFormula
- viewRoleFormulaUsers

### locode-platform-core/src/main/java/net/locode/platform/resource/service/TableStructManager.java (TableStructManager)
- deleteTableStruct
- getTableStruct
- listDatabaseTables
- makeCreateSql
- publishDatabaseTables
- publishModuleTables
- publishTable
- retrieveTableStruct
- statTables

### locode-platform-core/src/main/java/net/locode/platform/resource/service/TranslateColumn.java (TranslateColumn)
- translateLabel

### locode-platform-core/src/main/java/net/locode/platform/system/service/CachedDataSupplier.java (CachedDataSupplier)
- listAllUnitsByTenant
- listUserGroupsByTenant
- listUserRolesByTenant

### locode-platform-core/src/main/java/net/locode/platform/system/service/EnterpriseUserManager.java (EnterpriseUserManager)
- deleteTenantUserDirectoryById
- getTenantUserDirectoryById
- listLoginUserDirectory
- saveTenantUserDirectory
- updateTenantUserDirectory

### locode-platform-core/src/main/java/net/locode/platform/system/service/OrganizeManager.java (OrganizeManager)
- getUserUnit
- listSubUnitAsJSONArray
- listUnitInfosByCodes
- listUnitInfosByParams
- mapUnitListToJsonArray

### locode-platform-core/src/main/java/net/locode/platform/system/service/PersonalSettingManager.java (PersonalSettingManager)
- closeUserAutoLoginClient
- createUserTenant
- getUserAppSetUp
- listUserLoginInfo
- replyTenantInvite
- saveUserAppSetUp

### locode-platform-core/src/main/java/net/locode/platform/system/service/RolePowerManager.java (RolePowerManager)
- getUserRoleById
- listRoleUserByRole
- listRolesByTopUnit
- listUserRoleInfoByUser

### locode-platform-core/src/main/java/net/locode/platform/system/service/TenantManager.java (TenantManager)
- listUserTenants

### locode-platform-core/src/main/java/net/locode/platform/system/service/UserAuthManager.java (UserAuthManager)
- fetchLoginUser
- getUserOptPowers
- userAutoLogin
- userLogin
- userLogout

### locode-platform-core/src/main/java/net/locode/platform/system/service/UserInfoManager.java (UserInfoManager)
- deleteUser
- getUserByCode
- listUsersByCodes
- listUsersByProperties

### locode-platform-core/src/main/java/net/locode/platform/system/service/WorkGroupManager.java (WorkGroupManager)
- getMember

### locode-platform-core/src/main/java/net/locode/platform/workflow/service/FlowDefine.java (FlowDefine)
- disableFlow
- enableFlow
- getFlowDefJson
- getFlowInfo
- getLastVersionFlowInfo
- listAllNoteType
- listFlowByModule
- listFlowForSelectedByModule
- listRoleByType
- moveToRecycleBin
- publishFlowDef
- recoverFromRecycleBin
- saveDraftFlowDefJson
- saveNewFlowDefine
- updateFlowDefine

### locode-platform-core/src/main/java/net/locode/platform/workflow/service/FlowEngine.java (FlowEngine)
- createInstance
- forceCommit
- getFlowInstById
- getFlowStageByNodeInstId
- getNodeInstById
- listAllFlowInstByOptTag
- listFlowNodeForCreate
- listFlowWarning
- listNodeInstanceByNodeCode
- nodeCanBeReclaim
- reStartFlow
- reclaimNode
- resetFlowToThisNode
- updateFlowInstModuleInfo

### locode-platform-core/src/main/java/net/locode/platform/workflow/service/FlowEventManager.java (FlowEventManager)
- getEventByFlowEvent
- listEventForOpt
- saveNewEvent

### locode-platform-core/src/main/java/net/locode/platform/workflow/service/FlowInstManager.java (FlowInstManager)
- activateInstance
- activizeFlowInstTimer
- activizeNodeInstTimer
- activizeNodeInstance
- assignFlowWorkTeamByNode
- assignNodeTask
- deleteFlowInstById
- deleteFlowInstByIds
- deleteFlowOrganize
- deleteFlowWorkTeam
- forceDissociateRuning
- listFlowActionLogs
- listFlowActiveNodes
- listFlowInstNodes
- listFlowInstance
- listFlowVariables
- listNodeActionLogs
- listPauseTimerFlowInst
- listPauseTimerNodeInst
- listUserActionLogs
- resetFlowTimelimt
- resetNodeTimelimt
- resetStageTimeLimit
- stopInstance
- suspendFlowInstTimer
- suspendInstance
- suspendNodeInstTimer
- suspendNodeInstance
- updateFlow
- updateFlowInstModuleInfoAndUser
- updateFlowInstUnit
- updateFlowInstanceTeamAndVar
- updateFlowWorkTeam
- updateNodeInstUnit
- updateNodeRoleInfo
- updateNodeState
- upgradeFlowVersion
- viewFlowNodeInstance
- viewFlowOrganize
- viewFlowOrganizeList
- viewFlowVariablesByVarName
- viewFlowWorkTeam
- viewNodeVariable

### locode-platform-core/src/main/java/net/locode/platform/workflow/service/FlowModuleManager.java (FlowModuleManager)
- deleteFlowOrganizeDefineById
- deleteFlowRoleDefine
- deleteFlowRoleDefineById
- deleteFlowStageDefineById
- deleteFlowVariableDefine
- deleteFlowVariableDefineById
- listFlowOrganizeDefines
- listFlowOrganizeDefinesForMap
- listFlowRoleDefines
- listFlowRoleDefinesForMap
- listFlowStageDefines
- listFlowStageDefinesForMap
- listFlowVariableDefines
- listFlowVariableDefinesForMap

### locode-platform-core/src/main/java/net/locode/platform/workflow/service/FlowScriptRunTime.java (FlowScriptRunTime)
- runFlowScript

### locode-platform-core/src/main/java/net/locode/platform/workflow/service/FlowTaskManager.java (FlowTaskManager)
- deleteRoleRelegate
- getRoleRelegateById
- listRelegateListByUser
- listUserCompleteTasks

## Other Classes

### locode-platform-core/src/main/java/net/locode/platform/application/controller/ApplicationController.java (ApplicationController)
- assertTenantAdmin
- assertTenantUser
- changeApplicationManager
- createResult
- deleteApplication
- deleteApplicationResource
- deleteApplicationResources
- getApplicationDetail
- getApplicationStatistics
- listApplicationResources
- updateApplicationFrontendConfig
- updateApplicationInfo

### locode-platform-core/src/main/java/net/locode/platform/application/controller/ApplicationVersionController.java (ApplicationVersionController)
- createResult
- createVersionFromDraft
- createVersionFromPublished
- deleteVersion
- downloadVersion
- gitSync
- importVersionToDraft
- importVersionToPublished
- listVersions
- pullVersionFromGit
- setCreator
- uploadVersion

### locode-platform-core/src/main/java/net/locode/platform/application/controller/HistoryVersionController.java (HistoryVersionController)
- createResult
- deleteHistoryVersion
- getHistoryVersion
- listHistoryVersions
- setCreator

### locode-platform-core/src/main/java/net/locode/platform/application/controller/ModuleController.java (ModuleController)
- assertTenantUser
- deleteModule
- getModule
- getModuleRequirementDesc
- getModuleTableDesignJson
- listModulesByApp
- updateModuleInfo
- updateModuleRequirementDesc
- updateModuleTableDesignJson
- updateRequirementDesc
- updateTableDesignJson

### locode-platform-core/src/main/java/net/locode/platform/application/po/ModuleInfo.java (ModuleInfo)
- ArrayList
- MetaRelation
- extraReferenceRelations
- extraReferenceTables
- setChildTableId
- setParentTableId
- setRelationComment
- setRelationDetail
- setRelationName

### locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ApplicationManagerImpl.java (ApplicationManagerImpl)
- FileLibraryInfo
- ImGroup
- WorkGroup
- changeApplicationManager
- createDefaultModules
- createFileLibraryInfo
- deleteApplication
- getMember
- listMemberByRole
- saveFileFolderInfo
- saveGroup
- setAppSetUp
- setAppStatus
- setAppType
- setApplicationManager
- setAuthDesc
- setCreator
- setFolderId
- setFolderName
- setGroupId
- setGroupName
- setGroupType
- setIsInToolbar
- setLastUpdator
- setLibraryId
- setLibraryName
- setLibraryType
- setLogoFileId
- setModuleId
- setModuleName
- setModuleType
- setOrderInd
- setOwnUnit
- setParentFolder
- setReadPower
- setWritePower
- updateApplicationFrontendConfig
- updateApplicationInfo

### locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ApplicationResourcesManagerImpl.java (ApplicationResourcesManagerImpl)
- assertResourcePower
- deleteApplicationResource
- getApplicationStatistics
- getResourceInfoById
- listApplicationResources
- listResourceApps
- setAllotTime
- setAllotUser

### locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ApplicationVersionManagerImpl.java (ApplicationVersionManagerImpl)
- ApplicationVersion
- ArrayList
- HashMap
- IOException
- RuntimeException
- buildCommitMessage
- buildLocalRepoPath
- buildTempRepoPath
- checkoutCommit
- compress
- copyRepoFilesToTemp
- createApplicationVersion
- createDirectories
- createVersionFromDraft
- createVersionFromPublished
- deleteDirect
- deleteVersion
- downloadVersion
- exportApplicationInfo
- exportDataCheckRules
- exportDataDictionary
- exportFileFolders
- exportFileList
- exportFlowContextDefines
- exportFlowLastVersion
- exportMetaData
- exportModuleData
- exportOptApiInfosByModule
- exportPageDefinesByModule
- exportResourceInfo
- exportRoleFormulas
- extraReferenceTables
- getNoteInfo
- getParentFile
- gitSync
- importApplicationInfo
- importDataDictionary
- importFlowDefines
- importOptApiDrafts
- importPageDrafts
- importVersionToDraft
- importVersionToPublished
- listVersions
- mkdirs
- publishPageDraft
- pullVersionFromGit
- readString
- replaceIdsInJsonObject
- replaceIdsInJsonString
- saveJsonToFile
- saveStringToFile
- setAppPageDefinition
- setBackupFilePath
- setCreator
- setDataOptDescJson
- setDataStructure
- setExpireCallApi
- setFileOwner
- setFileType
- setFlowJsonDesc
- setGitCommitId
- setLastUpdator
- setLibraryId
- setMergeStatus
- setMergeTime
- setNoteInfo
- setPageDefinition
- setSchemaProps
- setSourceType
- setVersionLabel
- setVersionType
- toFile
- updateApiJsonFields
- updateFlowJsonFields
- updateJsonFieldsWithIdMapping
- updatePageJsonFields
- uploadVersion
- writeString

### locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ExchangeManagerImpl.java (ExchangeManagerImpl)
- ArrayList
- HashMap
- copyMetaTable
- exportApplicationInfo
- exportDataCheckRules
- exportDataDictionary
- exportFileFolders
- exportFileList
- exportFlowContextDefines
- exportFlowLastVersion
- exportMetaData
- exportOptApiInfosByModule
- exportPageDefinesByModule
- exportResourceInfo
- exportRoleFormulas
- fetchFlowCode
- fetchObjectReference
- fetchOptApiId
- fetchPageDraftId
- findApplicationId
- findSimilarApi
- findSimilarCatalog
- findSimilarFlow
- findSimilarFormula
- findSimilarModule
- findSimilarPage
- findSimilarRule
- findTopUnit
- getList
- getMetaTableWithColumnsById
- getObjectByProperties
- importApplicationInfo
- importDataCheckRule
- importDataCheckRules
- importDataDictionaries
- importDataDictionary
- importFlowDefine
- importFlowDefines
- importMetaData
- importOptApiDraft
- importOptApiDrafts
- importPageDraft
- importPageDrafts
- importRoleFormula
- importRoleFormulas
- importTableStruct
- listApiWithDefByModuleId
- listCatalogByApp
- listFilesByLibraryAndCatalogAB
- listFlowDraftByModule
- listFormulasByTopUnit
- listLastVersionFlowByModule
- listModulesWithDesignByApp
- listPageWithDefByModuleId
- mergeApplicationResource
- mergeDictionaries
- setAllotTime
- setAllotUser
- setAssociationType
- setCatalogCode
- setCreator
- setFormulaCode
- setLastUpdator
- setLogoFileId
- setModuleId
- setOptApiId
- setPageId
- setPreModuleId
- setPublishStatus
- setResourceId
- setResourceType
- setRuleId
- setTableId
- sortAsTree
- updateModuleDesignDoc
- updateOrmConfigField
- updateSourceId
- updateSourceIdByModule

### locode-platform-core/src/main/java/net/locode/platform/application/service/impl/GitRepoManagerImpl.java (GitRepoManagerImpl)
- ArrayList
- CanonicalTreeParser
- GitConfigInfo
- HashSet
- IOException
- RuntimeException
- UsernamePasswordCredentialsProvider
- addFilepattern
- addFilesToIndex
- buildLocalRepoPath
- checkout
- checkoutBranch
- checkoutCommit
- cloneLocalRepository
- compress
- compressRepositoryToZip
- configureRemote
- copyFilesToRepo
- createDirectories
- diff
- executeReset
- getCredentialsProvider
- getRelativePath
- handlePushResults
- initLocalRepository
- insert
- mkdirs
- notEmpty
- notNull
- parseGitConfig
- performLocalRollback
- performRemotePush
- performRemoteRollback
- pullFromRemote
- reset
- setCredentialsProvider
- setFileOwner
- setFileType
- setForce
- setLibraryId
- setRefSpecs
- setRemote
- setRemoteBranchName
- setString
- status
- validateApplicationInfo
- validateRemoteUrl

### locode-platform-core/src/main/java/net/locode/platform/application/service/impl/HistoryManagerImpl.java (HistoryManagerImpl)
- deleteHistoryVersion
- getHistoryVersion
- listHistoryVersions

### locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ModuleManagerImpl.java (ModuleManagerImpl)
- deleteModule
- getModuleRequirementDesc
- getModuleTableDesignJson
- listModulesByApp
- saveModuleInfo
- setCreator
- setIconUri
- setIsInToolbar
- setLastUpdator
- setModuleName
- setModuleType
- setOrderInd
- setPageCode
- setPreModuleId
- setRequirementDesc
- setTableDesignJson
- sortAsTree
- updateModuleInfo
- updateModuleRequirementDesc
- updateModuleTableDesignJson

### locode-platform-core/src/main/java/net/locode/platform/dde/controller/ApiDocumentController.java (ApiDocumentController)
- getApiDocument
- updateApiDocument

### locode-platform-core/src/main/java/net/locode/platform/dde/controller/ApiFakeController.java (ApiFakeController)
- getApiPublishTime
- getFakeData
- judgePower
- makeDataOptContext
- mapUrlToApiId
- writeOriginalObject

### locode-platform-core/src/main/java/net/locode/platform/dde/controller/ApiRouteController.java (ApiRouteController)
- mapUrlToApiId
- returnObject

### locode-platform-core/src/main/java/net/locode/platform/dde/controller/RunDraftController.java (RunDraftController)
- VariableFormula
- returnObject
- setExtendFuncMap
- setTrans

### locode-platform-core/src/main/java/net/locode/platform/dde/controller/DoApiController.java (DoApiController)
- ArrayList
- ConcurrentHashMap
- HashMap
- StandardServletMultipartResolver
- callOptApi
- downFileRange
- errorApi
- fetchRequestCookies
- fetchRequestHeaders
- getApiPublishTime
- getApiRoleList
- getFileMap
- getOptApiDraft
- getResource
- getUserRolesByTopUnit
- judgePower
- makeDataOptContext
- readStringFromInputStream
- resolveMultipart
- returnObject
- setBreakStepNo
- setDebugId
- setRunType
- writeOriginalObject

### locode-platform-core/src/main/java/net/locode/platform/dde/controller/OptApiInfoController.java (OptApiInfoController)
- getOptApiDraft
- moveOptApiToRecycleBin
- moveToRecycleBin
- recoverFromRecycleBin
- recoverOptApiFromRecycleBin
- setCreator
- setLastUpdator

### locode-platform-core/src/main/java/net/locode/platform/dde/controller/OptScopeController.java (OptScopeController)
- deleteOptDataScope
- listOptDataScopesByModule
- setLastUpdator

### locode-platform-core/src/main/java/net/locode/platform/dde/controller/RunApiController.java (RunApiController)
- returnObject

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/RouteMetadata.java (RouteMetadata)
- getPublishedApiId
- mapUrlToApiId
- rebuildMetadataTree

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/RunOptApi.java (RunOptApi)
- callOptApi
- directCallApi

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/CommitTransactionOperation.java (CommitTransactionOperation)
- commitAll
- rollbackAll

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/DataPowerFilter.java (DataPowerFilter)
- HashSet
- LeftRightPair
- Lexer
- addSourceData
- calcSystemOperators
- calcSystemUnitsByExp
- checkObjectFilter
- getAWord
- getCurrPos
- getPowerFilterTranslater
- mapParamFormula
- obtainMapInfoFromClass
- seekTo
- translateColumn
- translateParam
- translateQueryFilter

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/DataScopePowerManager.java (DataScopePowerManager)
- createUserDataPowerFilter
- listUserDataFiltersByApiId

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/DataScopePowerManagerImpl.java (DataScopePowerManagerImpl)
- addSourceData
- createUserDataPowerFilter
- getUserAppSetUpById
- getUserRolesByTopUnit
- listDataScopeFilters
- listRolePowerScopeByApiId
- listUserDataFiltersByApiId

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/EsQueryOperation.java (EsQueryOperation)
- ArrayList
- HashMap
- fetchESClient
- makeFilterCondition
- minimumShouldMatch
- totalCount

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/EsWriteOperation.java (EsWriteOperation)
- ArrayList
- batchSaveDocuments
- bulk
- delete
- deleteCustomDocument
- fetchESClient
- truncateIndexObject

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/HttpServiceOperation.java (HttpServiceOperation)
- HashMap
- HttpGet
- HttpPost
- HttpPut
- addBinaryBody
- addTextBody
- buildMultiPartEntity
- cookies
- createHttpClient
- createLogDetail
- dataOfJson
- extraFileName
- fetchFileDataFromResponse
- fetchFileDataSetByUrl
- fetchHttpContext
- getHeaders
- getHttpClientContext
- headers
- mapUrlTemplateAsFormula
- parentCookies
- parentHeaders
- prepareHttpRequest
- saveDebugLog
- setBoundary
- setEntity
- setHeader
- setLogInfo
- stringToReceiveJson
- timeout
- valueOfJson
- writeInputStreamToOutputStream

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/MetadataQueryOperation.java (MetadataQueryOperation)
- HashMap
- addSourceData
- createResult
- createUserDataPowerFilter
- desensitize
- getObjectWithChildren
- getTableInfo
- listUserDataFiltersByApiId
- mapJsonObject
- pageQueryObjects
- setPageNo
- setPageSize
- translateQueryFilter

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/MetadataUpdateOperation.java (MetadataUpdateOperation)
- createUserDataPowerFilter
- getTableInfo
- listUserDataFiltersByApiId
- mergeObjectWithChildren
- saveObjectWithChildren
- softDeleteObjectWithChildren
- updateObjectWithChildren
- updateObjectWithChildrenCheckVersion

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/QuerySqlOperation.java (QuerySqlOperation)
- addSourceData
- buildFilterSql
- buildGetCountSQL
- createLogDetail
- createUserDataPowerFilter
- fetchConnect
- findObjectsByNamedSqlAsJSON
- listUserDataFiltersByApiId
- queryDatabase
- setLogInfo
- setTotalRows

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/RedisReadOperation.java (RedisReadOperation)
- sync

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/RedisWriteOperation.java (RedisWriteOperation)
- expire
- set
- sync

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/RunSqlOperation.java (RunSqlOperation)
- fetchConnect

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/WriteSqlOperation.java (WriteSqlOperation)
- ArrayList
- addBatch
- batchInsertObjects
- batchMergeObjects
- batchUpdateObjects
- buildInsertSql
- buildUpdateSql
- clearBatch
- createAccessExceptionWithData
- executeBatch
- executeQuery
- executeUpdate
- fetchConnect
- fetchGeneratedKey
- fetchObjectsId
- getGeneratedKeys
- getTableInfoWithRelations
- insertObject
- insertObjectOneByOne
- mergeObject
- mergeObjectOneByOne
- prepareObjectForSave
- printSql
- setQueryStmtParameters
- transNamedParamSqlToParamSql
- updateObjectOneByOne

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/file/ChartImageOperation.java (ChartImageOperation)
- createChartImage

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/file/CheckFileOperation.java (CheckFileOperation)
- ImageInfo
- checkFileSize
- checkImageSize
- checkXMLSchema
- dpiX
- dpiY
- getAsTree
- getChildNodes
- getHeight
- getImageInfo
- getImageMetadata
- getImageReaders
- getNamedItem
- getWidth
- item
- parseDimensionNode
- parseStandardDpi
- setInput
- validate

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/file/DocReportOperation.java (DocReportOperation)
- FieldsMetadata
- JsonDocxContext
- addFieldAsImage
- addImageMeta
- generateWord
- getFieldsMetadata
- getRegistry
- process
- setFieldsMetadata

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/file/DocToPdfOperation.java (DocToPdfOperation)
- ArrayList
- excel2Pdf
- ofd2Pdf
- writeInputStreamToOutputStream

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/file/ExcelExportOperation.java (ExcelExportOperation)
- XSSFWorkbook
- createSheet
- excel2Pdf
- exportExcel
- fileName
- generateExcelSheet
- generateExcelStream
- getSheet
- mapColumnIndex
- saveObjectsToExcelSheet

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/file/ExcelImportOperation.java (ExcelImportOperation)
- mapColumnIndex

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/file/FtpDownloadOperation.java (FtpDownloadOperation)
- getFtp
- mergeFileName
- retrieveFile

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/file/FtpOperationUtil.java (FtpOperationUtil)
- ConcurrentHashMap
- FTPClient
- Proxy
- changeWorkingDirectory
- connect
- connectFtp
- disconnect
- enterLocalPassiveMode
- getFtp
- getReplyCode
- mergeFileName
- reconnect
- sendNoOp
- setControlEncoding
- setFileType
- setProxy

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/file/FtpUploadOperation.java (FtpUploadOperation)
- getFtp
- mergeFileName
- storeFile

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/file/LoadFileOperation.java (LoadFileOperation)
- ArrayList

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/file/MarkAndShadeOperation.java (MarkAndShadeOperation)
- ArrayList
- addImage2Pdf
- addImageWaterMark
- addPdfShade
- addPdfWaterMark
- addWatermark4Pdf
- checkFileType
- createPdfImage
- pdfHighlightKeywords

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/file/MergeFileOperation.java (MergeFileOperation)
- ArrayList
- mergePdfFiles

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/file/QrCodeOperation.java (QrCodeOperation)
- ArrayList
- QrCodeConfig
- bufferedImagesToA4SizePdf
- createQRImage
- getPadding
- loadQrCodeConfig
- mergeImages
- setContent
- setDownText
- setDownTextColor
- setDownTextFontSize
- setDownTextFontType
- setFrameColor
- setLogoImage
- setOffColor
- setOnColor
- setPadding
- setQrHeight
- setQrWidth
- setTopText
- setTopTextColor
- setTopTextFontSize
- setTopTextFontType

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/file/ReadCsvOperation.java (ReadCsvOperation)
- readDataFromInputStream

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/file/ReadObjectFileOperation.java (ReadObjectFileOperation)
- readStringFromInputStream

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/file/SaveFileOperation.java (SaveFileOperation)
- setCreator
- setFileCatalog
- setFileDesc
- setFileId
- setFileMd5
- setFileOwner
- setFileSize
- setFileState
- setFileType
- setFileUnit
- setLibraryId
- setModuleId
- setOptTag

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/file/SqliteExportOperation.java (SqliteExportOperation)
- MutablePair
- SqliteDDLOperations
- SqliteJsonObjectDao
- fetchTableNameAndPrimaryKey
- humpNameToColumn
- readBytesFromFile
- setTablePrimaryKey
- writeTableData
- writeTableData2DB
- writeTablesData2DB

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/file/SqliteImportOperation.java (SqliteImportOperation)
- findObjectsAsJSON
- listTables
- readDataFormTable
- readDataFormTables
- readDataUsingSql
- trimSqlIdentifier
- validateSqlStatement
- writeInputStreamToFile

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/file/WriteCsvOperation.java (WriteCsvOperation)
- saveData2OutputStream

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/file/WriteObjectFileOperation.java (WriteObjectFileOperation)
- objBytes
- objectToXMLString

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/file/ZipUnzipOperation.java (ZipUnzipOperation)
- ArrayList
- HashMap
- ZipArchiveEntry
- ZipArchiveOutputStream
- closeArchiveEntry
- createTempFile
- delete
- getEntries
- getRuntime
- maxMemory
- nextElement
- putArchiveEntry
- setCreateUnicodeExtraFields
- setEncoding
- unzipFileDatasetList
- zipFileDatasetList

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/logic/AppendFieldOperation.java (AppendFieldOperation)
- appendDeriveField
- setTargetData
- splitLabel

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/logic/AssignmentOperation.java (AssignmentOperation)
- deleteProperty
- mergeTwoObject
- objectToList
- setProperty
- setTargetData
- splitLabel
- unionTwoObject

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/logic/CheckRuleOperation.java (CheckRuleOperation)
- HashMap
- appendChekData
- checkData
- getTableInfo
- listRulesByIds
- makeTableCheckRules

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/logic/CrossTableOperation.java (CrossTableOperation)
- ArrayList
- HashMap
- RuntimeException
- compute
- crossTabulation
- sortByFields
- union

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/logic/DecipherOperation.java (DecipherOperation)
- decipherBytes
- decodeBase64
- decodeBytes
- decodeHex
- decrypt
- decryptAsCBCType
- decryptEcbPadding
- decryptUserPrivateKey
- makeCbcKey

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/logic/DesensitizeOperation.java (DesensitizeOperation)
- desensitize
- setTargetData
- splitLabel

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/logic/EncryptOperation.java (EncryptOperation)
- MutablePair
- encrypt
- encryptAsCBCType
- encryptData
- encryptEcbPadding
- encryptUsePublicKey
- makeCbcKey

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/logic/FilterDataOperation.java (FilterDataOperation)
- ArrayList
- filterDateSet

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/logic/InterLineCalcOperation.java (InterLineCalcOperation)
- ArrayList
- HashMap
- analyseDataset
- analyseDatasetGroup
- mapCollectionToMap
- setCurrentPos
- setLength
- setOffset
- sortByFields
- union

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/logic/IntersectSetOperation.java (IntersectSetOperation)
- ArrayList
- HashMap
- compareTwoRowWithMap
- intersectTwoDataSet
- sortByFields
- splitMainAndSlave

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/logic/JoinDataOperation.java (JoinDataOperation)
- ArrayList
- HashMap
- compareTwoRowWithMap
- compile
- joinTwoDataSet
- leftAppendTwoDataSet
- sortByFields
- splitMainAndSlave

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/logic/MapDataOperation.java (MapDataOperation)
- ArrayList
- HashMap
- VariableFormula
- mapDateSetByFormula
- setExtendFuncMap
- setTrans

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/logic/MinusSetOperation.java (MinusSetOperation)
- ArrayList
- HashMap
- compareTwoRowWithMap
- minusTwoDataSet
- sortByFields
- splitMainAndSlave

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/logic/ObjectCompareOperation.java (ObjectCompareOperation)
- ArrayList

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/logic/RunScriptOperation.java (RunScriptOperation)
- JSRuntimeContext
- PythonRuntimeContext
- callFunc
- compileScript

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/logic/SignatureVerifyOperation.java (SignatureVerifyOperation)
- decode
- decodeBase64
- sign
- toHexString
- verify

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/logic/SortAsTreeOperation.java (SortAsTreeOperation)
- sortAsTree

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/logic/SortDataOperation.java (SortDataOperation)
- sortByFields

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/logic/StatisticOperation.java (StatisticOperation)
- ArrayList
- HashMap
- geometricMean
- makeNewStatRow
- maxString
- mean
- minString
- product
- sortByFields
- statDataset
- sumLog
- sumSq
- variance

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/logic/ToTreeOperation.java (ToTreeOperation)
- sortAsTreeAndToJSON2

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/logic/UnionSetOperation.java (UnionSetOperation)
- ArrayList
- unionTwoDataSet

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/system/DictionaryOperation.java (DictionaryOperation)
- getDictionary
- storedAsTree

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/system/LogQueryOperation.java (LogQueryOperation)
- HashMap
- createResult

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/system/NotificationOperation.java (NotificationOperation)
- SystemNotice
- createSystemNotify
- saveSystemNotice
- sendMessageAppointedType
- setCreator
- setNoticeId
- setNoticeStatus
- setNoticeTime

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/system/SerialNumberOperation.java (SerialNumberOperation)
- HashMap
- newNextLsh
- newNextLshBaseDay
- newNextLshBaseMonth
- newNextLshBaseWeek
- newNextLshBaseYear
- viewNextLsh
- viewNextLshBaseDay
- viewNextLshBaseMonth
- viewNextLshBaseWeek
- viewNextLshBaseYear

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/system/SessionDataOperation.java (SessionDataOperation)
- clearSessionData
- fetchLoginUser
- getCurrentRequest
- getUserByCode
- handleKickOthers
- handleLogin
- handleLogout
- handleSessionData
- kickSessionByName
- setSessionLoginInfo
- setSessionUser

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/system/UnitFilterOperation.java (UnitFilterOperation)
- calcSystemUnitsByExp
- getFormulaByCode
- listSubUnitAsJSONArray
- listUnitInfosByCodes
- listUnitInfosByParams
- mapUnitListToJsonArray

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/system/UnitManagerOperation.java (UnitManagerOperation)
- to

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/system/UserFilterOperation.java (UserFilterOperation)
- calcSystemOperators
- getFormulaByCode
- listUsersByCodes
- listUsersByProperties

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/system/UserManagerOperation.java (UserManagerOperation)
- deleteUser
- setCreator
- setLastUpdator
- to

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/system/UserRoleManagerOperation.java (UserRoleManagerOperation)
- setCreator
- to

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/system/UserRoleQueryOperation.java (UserRoleQueryOperation)
- listUserRoleInfoByUser

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/system/UserUnitManagerOperation.java (UserUnitManagerOperation)
- setLastUpdator
- to

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/system/WorkCalendarOperation.java (WorkCalendarOperation)
- calcHolidays
- calcWorkDays
- handleCalcHolidays
- handleCalcWorkDays
- handleCalcWorkingDeadline
- handleIsWorkDay
- handleRangeHolidays
- handleRangeWorkDays
- isWorkDay
- rangeHolidays
- rangeWorkDays

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow/CreateFlowOperation.java (CreateFlowOperation)
- HashMap
- createInstance
- fillSubmitOptOptions
- loadFromMap
- setClientLocale
- setFlowOrganizes
- setFlowRoleUsers
- setGlobalVariables
- setLoginInfo
- setSessionUser
- setVariables

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow/FlowDispatchOperation.java (FlowDispatchOperation)
- assignNodeTask
- handleAddPreNode
- handleReclaimNode
- handleResetNode
- handleRollbackNode
- reclaimNode
- resetFlowToThisNode

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow/FlowRuntimeOperation.java (FlowRuntimeOperation)
- ArrayList
- deleteFlowOrganize
- getNodeInstById
- normalizeStringList

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow/FlowScriptOperation.java (FlowScriptOperation)
- createVariableTranslate
- fillSubmitOptOptions
- getFlowInstById
- getNodeInstById
- loadFromMap
- runFlowScript

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow/FlowStatusOperation.java (FlowStatusOperation)
- activateInstance
- activizeNodeInstance
- deleteFlowInstById
- handleActivateNode
- handleDeleteFlow
- handleFlowInstStatus
- handleSuspendNode
- handleUpdateNodeState
- stopInstance
- suspendInstance
- suspendNodeInstance
- updateNodeState

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow/SubmitFlowOperation.java (SubmitFlowOperation)
- fillSubmitOptOptions
- loadFromMap

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow/TaskListOperation.java (TaskListOperation)
- HashMap
- applySortParams
- buildPageDesc
- buildQueryParams
- handleNodeOperators
- handleTaskQuery
- mergeParamList
- setPageNo
- setPageSize
- validateUserCode

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow/TaskManagerOperation.java (TaskManagerOperation)
- ArrayList
- HashMap
- RoleRelegate
- deleteRoleRelegate
- handleCreateRelegate
- handleDeleteRelegate
- handleListRelegate
- handleMoveTask
- listFlowInstance
- listRelegateListByUser
- putIfAbsent
- setExpireTime
- setGrantDesc
- setGrantee
- setGrantor
- setModuleId
- setRelegateStatus
- setRoleType

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/impl/BizOptFlowImpl.java (BizOptFlowImpl)
- HashMap
- breadthFirstTraverseForest
- calcBranchStep
- commitAndRelease
- createLogDetail
- depthFirstTraverseForest
- getRangeSet
- isRangeEnd
- iter
- moduleSchedule
- objectToList
- returnResult
- rollbackAndRelease
- runCycle
- runInner
- runModule
- runOneStepOpt
- runStep
- setCallApiLog
- setErrorPieces
- setLogInfo
- setNeedRollback
- setOptApiInfo
- setRunBeginTime
- setRunType
- setSuccessPieces

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/impl/RouteMetadataImpl.java (RouteMetadataImpl)
- ArrayList
- CachedMap
- ImmutablePair
- buildMetadataTree
- decode
- evictIdentifiedCache
- fetchChildNode
- getCachedValue
- getChildNode
- getPublishedApiId
- listApiWithRoute
- mapUrlToApiId
- parseRequestUrl
- parseRouteUrl
- rebuildMetadataTree
- setOptApiId

### locode-platform-core/src/main/java/net/locode/platform/dde/engine/impl/RunOptApiImpl.java (RunOptApiImpl)
- CronExpression
- buildLogInfo
- callOptApi
- connect
- dealException
- directCallApi
- expire
- fetchBizModelFromBuf
- innerRunApi
- makeBizModelBufId
- runOptModule
- saveTaskLog
- set
- setApiType
- setBizModelBuf
- setCallApiLog
- setErrorPieces
- setLogId
- setLogInfo
- setLogType
- setModuleId
- setOptApiInfo
- setOptNodeId
- setOtherMessage
- setRequestIp
- setRequestParams
- setRunBeginTime
- setRunEndTime
- setRunType
- setRunner
- setStepNo
- setSuccessPieces
- setTaskId
- sync
- updateApiData

### locode-platform-core/src/main/java/net/locode/platform/dde/po/OptApiDraft.java (OptApiDraft)
- HashMap

### locode-platform-core/src/main/java/net/locode/platform/dde/po/OptApiInfo.java (OptApiInfo)
- HashMap

### locode-platform-core/src/main/java/net/locode/platform/dde/service/impl/ApiDocumentManagerImpl.java (ApiDocumentManagerImpl)
- getApiDocument
- normalizeFakeData
- updateApiDocument

### locode-platform-core/src/main/java/net/locode/platform/dde/service/impl/OptApiInfoManagerImpl.java (OptApiInfoManagerImpl)
- ArrayList
- getApiPublishTime
- getOptApiDraft
- listApisByModuleId
- listOptApiDrafts
- listOptApiDraftsByModule
- moveToRecycleBin
- recoverFromRecycleBin
- saveOptApiDraft
- setApiTag
- setBufferFreshPeriod
- setBufferFreshPeriodType
- setCreator
- setDataOptDescJson
- setDeleted
- setFallBackLevel
- setLastUpdator
- setModuleId
- setNeedRollback
- setOptApiId
- setOptDesc
- setOptName
- setOptOrder
- setOptStatus
- setPublishTime
- setRequestBodyType
- setRouteUrl
- setSchemaProps
- setSourceId
- setTaskCron
- setTaskType
- storedAsTree

### locode-platform-core/src/main/java/net/locode/platform/dde/service/impl/OptDataScopeManagerImpl.java (OptDataScopeManagerImpl)
- deleteOptDataScope
- listOptDataScopesByModule

### locode-platform-core/src/main/java/net/locode/platform/dde/service/impl/TaskLogManagerImpl.java (TaskLogManagerImpl)
- ArrayList
- ConcurrentLinkedQueue
- ScheduledThreadPoolExecutor
- appendapiName
- deleteLogById
- deleteTaskLogById
- getLog
- getLogWithDetail
- listLogsByProperties
- listTaskLog
- map
- mapOptApiName
- offer
- poll
- saveLog
- saveLogDetails
- saveTaskLog
- scheduleWithFixedDelay
- setLogId
- statApiCallSum
- statApiCallSumByApplication
- statApiCallSumByTask
- statApiCallSumByTopUnit
- statApiEfficiency
- statCallSumByOs
- statTopActive
- statTopFailed
- statTopTask

### locode-platform-core/src/main/java/net/locode/platform/dde/utils/ApiRouteTree.java (ApiRouteTree)
- HashMap
- computeIfAbsent
- fetchChildNode
- getChildNode

### locode-platform-core/src/main/java/net/locode/platform/dde/utils/BizModelJSONTransform.java (BizModelJSONTransform)
- ArrayList
- VariableFormula
- clearStackValue
- fetchRootData
- mapTemplateStringAsFormula
- popStackValue
- pushStackValue
- set
- setExtendFuncMap
- setTrans

### locode-platform-core/src/main/java/net/locode/platform/dde/utils/BizOptUtil.java (BizOptUtil)
- createLogDetail
- setCode
- setLogType
- setOptNodeId
- setRunBeginTime
- setRunEndTime
- setStepNo
- setTargetData

### locode-platform-core/src/main/java/net/locode/platform/dde/utils/DataRowGroupVariableTranslate.java (DataRowGroupVariableTranslate)
- fetchRootData

### locode-platform-core/src/main/java/net/locode/platform/dde/utils/DataRowVariableTranslate.java (DataRowVariableTranslate)
- fetchRootData

### locode-platform-core/src/main/java/net/locode/platform/dde/utils/DataSetOptUtil.java (DataSetOptUtil)
- ArrayList
- HashMap
- compareTwoRowWithMap
- extractInputStreamText
- getDataPiece
- sortByFields
- splitMainAndSlave

### locode-platform-core/src/main/java/net/locode/platform/file/controller/DownloadController.java (DownloadController)
- AutoDetectReader
- RuntimeException
- checkWebAccessFilePower
- compressFiles
- compressFolder
- compressFolderFiles
- downFileRange
- fileName
- getCharset
- getFileFolderInfoById
- getFileStoreInfoById
- listFilesByFolderId
- listSubFoldersByFolderId
- makePreviewFile
- setHeader
- writeDownloadFileLog
- writeErrorMessageJson
- writeHttpErrorMessage

### locode-platform-core/src/main/java/net/locode/platform/file/controller/FileController.java (FileController)
- assertTenantAdmin
- assertTenantUser
- checkWebAccessFilePower
- createFileLibraryInfo
- deleteFileFolder
- deleteFileLibrary
- getFileFolderInfoById
- getFileInfo
- getFileLibrary
- listFilesByFolderId
- listFolderFiles
- listSubFoldersByFolderId
- saveFileFolderInfo
- setCreator
- setFileCatalog
- setFileDesc
- setFileOwner
- setFileUnit
- setFolderId
- setFolderName
- setIsDeleted
- setLastUpdator
- setLibraryId
- setLibraryName
- setLibraryType
- setModuleId
- setOptTag
- setOwnUnit
- setOwnUser
- setReadPower
- setWritePower
- updateFileFolderInfo
- updateFileLibraryInfo

### locode-platform-core/src/main/java/net/locode/platform/file/controller/UploadController.java (UploadController)
- LeftRightPair
- StandardServletMultipartResolver
- checkFileRange
- checkSensitiveInfo
- checkUserUploadFilePower
- fetchFileInfoFromRequest
- fetchISFromStandardResolver
- fetchUploadFormFromRequest
- getExistFolderByPath
- getFileFolderInfoById
- getFileMap
- getFileStoreInfoById
- getFolderByPathNoExistCreate
- getRandomTempFilePath
- getResource
- increaseFileStoreReference
- isMultipartContent
- makeRangeCheckJson
- makeRangeUploadCompleteJson
- makeRangeUploadJson
- removeSvgJSAction
- resolveMultipart
- saveFileInfo
- saveFileStoreInfo
- setCreator
- setFileCatalog
- setFileDesc
- setFileId
- setFileMd5
- setFileOwner
- setFileSize
- setFileState
- setFileUnit
- setFolderId
- setLibraryId
- setModuleId
- setOptTag
- uploadFileRange
- uploadRange
- writeInputStreamToFile

### locode-platform-core/src/main/java/net/locode/platform/file/service/impl/FileInfoOptImpl.java (FileInfoOptImpl)
- FileDownloadAuth
- makePreviewFile
- mergeFileStoreInfo
- mergeObject
- saveFileInfo
- setAuthDesc
- setAuthTime
- setAuthor
- setFileId
- setFileMd5
- storeFileContent
- writeInputStreamToFile

### locode-platform-core/src/main/java/net/locode/platform/file/service/impl/FileManagerImpl.java (FileManagerImpl)
- ArrayList
- checkWebAccessFilePower
- countFileByMd5
- createFileLibraryInfo
- deleteFileFolder
- deleteFileLibrary
- deleteFileStore
- deleteFolderFiles
- fetchFileInfoByContent
- getExistFolderByPath
- getFileFolderInfoById
- getFileStoreInfoById
- getFolderByPathNoExistCreate
- getObjectByProperties
- increaseFileStoreReference
- isUserInUnit
- listFilesByFolderId
- listSubFoldersByFolderId
- makePreviewFile
- mergeFileStoreInfo
- saveFileFolderInfo
- saveFileInfo
- saveFileStoreInfo
- setCreator
- setFileId
- setFolderId
- setFolderName
- setLastUpdator
- setLibraryId
- setParentFolder
- setPreviewFileMd5
- setPreviewType
- setReadPower
- setWritePower
- updateFileFolderInfo
- updateFileLibraryInfo
- updateFileReferenceCount
- writeDownloadFileLog

### locode-platform-core/src/main/java/net/locode/platform/file/service/impl/SystemFileStore.java (SystemFileStore)
- move
- setFileMd5
- setFileSize
- setFileStorePath
- writeInputStreamToFile

### locode-platform-core/src/main/java/net/locode/platform/file/utils/AbstractOfficeToPdf.java (AbstractOfficeToPdf)
- excel2Pdf
- ofd2Pdf
- ppt2Pdf

### locode-platform-core/src/main/java/net/locode/platform/file/utils/FileRangeInfo.java (FileRangeInfo)
- bytes
- compile
- parseRange

### locode-platform-core/src/main/java/net/locode/platform/file/utils/SystemTempFileUtils.java (SystemTempFileUtils)
- checkFileCompleted
- checkMd5AndSize
- fetchMd5AndSize
- getRandomTempFilePath

### locode-platform-core/src/main/java/net/locode/platform/file/utils/UploadDownloadUtils.java (UploadDownloadUtils)
- BufferedOutputStream
- ImmutablePair
- StandardServletMultipartResolver
- downFileRange
- encodeDownloadFilename
- flush
- getFileMap
- getResource
- innerDownFileAll
- innerDownFileRange
- isMultipartContent
- makeRangeCheckJson
- makeRangeUploadCompleteJson
- makeRangeUploadJson
- parseRange
- resolveMultipart
- setFileSize
- setHeader
- setRangeEnd
- setStatus
- skip
- uploadRange
- writeInputStreamToOutputStream

### locode-platform-core/src/main/java/net/locode/platform/foundation/controller/CalendarController.java (CalendarController)
- listWorkDays
- mergeWorkDay
- seekEndOfMonth

### locode-platform-core/src/main/java/net/locode/platform/foundation/controller/NotifyController.java (NotifyController)
- createResult
- deleteSystemNotice
- deleteUserNotice
- getNoticeDetail
- getSystemNoticeById
- updateNoticeStatus

### locode-platform-core/src/main/java/net/locode/platform/foundation/controller/OptLogController.java (OptLogController)
- assertTenantAdmin

### locode-platform-core/src/main/java/net/locode/platform/foundation/po/WorkCalendar.java (WorkCalendar)
- convertStringToDate
- setWorkDate
- setWorkDay
- toWorkDayDate

### locode-platform-core/src/main/java/net/locode/platform/foundation/service/impl/ElkOptLogManagerImpl.java (ElkOptLogManagerImpl)
- ArrayList
- buildQueryFilter
- buildQueryPiece
- esSearch
- getDocumentById
- jsonObject
- mapSortBuilder
- obtainIndexer
- obtainSearcher
- setLogId
- setTotalRows
- updateOperationLog

### locode-platform-core/src/main/java/net/locode/platform/foundation/service/impl/OptFlowNoInfoManagerImpl.java (OptFlowNoInfoManagerImpl)
- HashMap
- assignNextLsh
- assignNextLshBaseDay
- assignNextLshBaseMonth
- assignNextLshBaseWeek
- assignNextLshBaseYear
- fetchFirstLsh
- getFlowNoById
- getFlowNoPoolById
- listLshBaseDayInPool
- listLshBaseMonthInPool
- listLshBaseWeekInPool
- listLshBaseYearInPool
- listLshInPool
- newNextLsh
- newNextLshBaseDay
- newNextLshBaseMonth
- newNextLshBaseWeek
- newNextLshBaseYear
- recordNextLsh
- recordNextLshBaseDay
- recordNextLshBaseMonth
- recordNextLshBaseWeek
- recordNextLshBaseYear
- releaseLsh
- releaseLshBaseDay
- releaseLshBaseMonth
- releaseLshBaseWeek
- releaseLshBaseYear
- reserveLsh
- saveNewFlowNoPool
- saveNewOptFlowNoInfo
- setCodeCode
- setCodeDate
- setCurNo
- setLastCodeTime
- setOwnerCode
- updateOptFlowNoInfo
- viewNextLsh
- viewNextLshBaseDay
- viewNextLshBaseMonth
- viewNextLshBaseWeek
- viewNextLshBaseYear

### locode-platform-core/src/main/java/net/locode/platform/foundation/service/impl/SystemNoticeManagerImpl.java (SystemNoticeManagerImpl)
- HashMap
- countObjectByProperties
- deleteSystemNotice
- getSystemNoticeById
- saveSystemNotice
- setNoticeId
- setNoticeStatus
- setNoticeTime
- updateNoticeStatus

### locode-platform-core/src/main/java/net/locode/platform/foundation/service/impl/WorkCalendarManagerImpl.java (WorkCalendarManagerImpl)
- ArrayList
- calcHolidays
- calcWeekendDays
- calcWorkDays
- isWorkDay
- listWorkDays
- mergeWorkDay
- rangeHolidays
- rangeWorkDays
- setDayType
- setWorkDay
- toWorkDayDate

### locode-platform-core/src/main/java/net/locode/platform/framework/certification/CertificateFilterAspect.java (CertificateFilterAspect)
- getArgs
- getUserPowerInfo
- params
- servletRequestAttributes

### locode-platform-core/src/main/java/net/locode/platform/framework/certification/DefaultPasswordEncoder.java (DefaultPasswordEncoder)
- checkPasswordUsBCrypt
- checkPasswordUsSM3
- checkPasswordUsSM3CodeAsSalt
- checkPasswordUsShaCodeAsSalt
- checkpw
- encodeBase64
- encodePasswordUsBCrypt
- gensalt

### locode-platform-core/src/main/java/net/locode/platform/framework/certification/SecurityMetadata.java (SecurityMetadata)
- ArrayList
- CachedMap
- ConcurrentHashMap
- HashMap
- HashSet
- applications
- assertAnyTeamMember
- assertOrganizeAdmin
- assertResourceAdmin
- assertTenantAdmin
- assertTenantUser
- evictIdentifiedCache
- fetchUserPowerInfo
- getApiRoleList
- getCachedValue
- getUserAppsByTopUnit
- getUserGroupRole
- getUserGroupRoleParameter
- getUserPowerInfo
- getUserRolesByTopUnit
- listUserGroupsByTenant
- listUserRolesByTenant
- releaseUserRoles
- userRoles

### locode-platform-core/src/main/java/net/locode/platform/framework/common/HttpReceiveJSON.java (HttpReceiveJSON)
- HashMap
- convertJSONToMap
- dataOfJson
- getDataAsArray
- getDataAsMap
- getDataAsObject
- getOriginalJSON
- isNull
- valueOfJson

### locode-platform-core/src/main/java/net/locode/platform/framework/common/JsonResultUtils.java (JsonResultUtils)
- BufferedOutputStream
- HashMap
- flush
- getWriter
- objectToXMLString
- sendError
- setHeader
- writeBlankJson
- writeErrorMessageJson
- writeHttpErrorMessage
- writeJavaScript
- writeMessageAndData
- writeMessageJson
- writeOriginalFile
- writeOriginalHtml
- writeOriginalImage
- writeOriginalJson
- writeOriginalObject
- writeOriginalResponse
- writeOriginalXml
- writeResponseDataAsJson
- writeResponseDataAsXml
- writeSingleDataJson
- writeSingleDataXml
- writeSingleErrorDataJson
- writeSuccessJson

### locode-platform-core/src/main/java/net/locode/platform/framework/common/PageQueryResult.java (PageQueryResult)
- createResult
- createResultMapDict
- innerCreateResult

### locode-platform-core/src/main/java/net/locode/platform/framework/common/WebOptUtils.java (WebOptUtils)
- containsAny
- fetchRequestCookies
- fetchRequestHeaders
- getCookies
- getHeaderNames
- getLanguage
- getRemoteAddr
- getRequestBody
- isAjax
- isFromMobile
- local
- nextElement
- readStringFromInputStream
- setExceptionNotAsHttpError

### locode-platform-core/src/main/java/net/locode/platform/framework/controller/BaseController.java (BaseController)
- HashMap
- exceptionHandler
- getBindingResult
- initBinder
- isDebugEnabled
- pretreatParameter
- registerCustomEditor
- setAutoGrowCollectionLimit
- writeHttpErrorMessage
- writeResponseDataAsJson

### locode-platform-core/src/main/java/net/locode/platform/framework/controller/DatePropertiesEditor.java (DatePropertiesEditor)
- setAsText
- setValue

### locode-platform-core/src/main/java/net/locode/platform/framework/controller/ResourceBaseController.java (ResourceBaseController)
- assertGetSessionUserCode
- lockResource
- releaseAll
- releaseLock
- releaseResource

### locode-platform-core/src/main/java/net/locode/platform/framework/controller/SqlDatePropertiesEditor.java (SqlDatePropertiesEditor)
- setAsText
- setValue

### locode-platform-core/src/main/java/net/locode/platform/framework/controller/SqlTimestampPropertiesEditor.java (SqlTimestampPropertiesEditor)
- Timestamp
- setAsText
- setValue

### locode-platform-core/src/main/java/net/locode/platform/framework/controller/StringPropertiesEditor.java (StringPropertiesEditor)
- getAsText
- setAsText
- setValue

### locode-platform-core/src/main/java/net/locode/platform/framework/controller/WrapUpResponseBodyReturnValueHandler.java (WrapUpResponseBodyReturnValueHandler)
- getNativeResponse
- hasMethodAnnotation
- objectToXMLString
- outputValue
- supportsReturnType
- writeJavaScript
- writeOriginalFile
- writeOriginalHtml
- writeOriginalImage
- writeOriginalObject
- writeOriginalXml
- writeWithMessageConverters

### locode-platform-core/src/main/java/net/locode/platform/framework/dictionary/CodeRepositoryCache.java (CodeRepositoryCache)
- ArrayList
- CachedMap
- HashMap
- ListAppendMap
- evictAllCache
- evictIdentifiedCache
- innerEvictCache
- listAllUnitsByTenant
- setAllCacheFreshPeriod
- setFreshPeriod
- setUserUnits
- sortAsTree

### locode-platform-core/src/main/java/net/locode/platform/framework/dictionary/CodeRepositoryUtil.java (CodeRepositoryUtil)
- CachedObject
- ConcurrentHashMap
- HashMap
- Lexer
- fetchSubUnits
- getAString
- getCachedValue
- getDataPiece
- getDataPieceByValue
- getDictionary
- getLabelValueMap
- listAllUserUnits
- listRoleUsers
- registerExtendedCodeRepo
- setFreshData
- transformTenantInitCatalog

### locode-platform-core/src/main/java/net/locode/platform/framework/dictionary/DictionaryMapColumn.java (DictionaryMapColumn)
- mapAnnotation
- setDictCatalog
- setExpression
- setFieldName
- setMapFieldName
- that

### locode-platform-core/src/main/java/net/locode/platform/framework/dictionary/DictionaryMapUtils.java (DictionaryMapUtils)
- ArrayList
- ConcurrentHashMap
- DictionaryMapBuilder
- HashMap
- addDictionaryDesc
- createDictionaryMapBuilder
- getAllGetterMethod
- getDeclaredFields
- getInterfaces
- getSuperclass
- jsonArray
- jsonObj
- mapAnnotation
- mapJsonObject
- mapJsonObjectCascade
- mergeDictionaryMapColumn

### locode-platform-core/src/main/java/net/locode/platform/framework/logbook/OperationLogCenter.java (OperationLogCenter)
- ArrayList
- ConcurrentLinkedQueue
- HashSet
- ScheduledThreadPoolExecutor
- addOptLogBlackList
- addOptLogWhiteList
- poll
- scheduleWithFixedDelay
- setRejectedExecutionHandler

### locode-platform-core/src/main/java/net/locode/platform/framework/logbook/RecordOperationLogAspect.java (RecordOperationLogAspect)
- HashMap
- beforeRun
- getArgs
- getMethodDescription
- getParameters
- getRemoteHost
- getTarget
- methodSignature
- optContent
- request
- writeOperationLog

### locode-platform-core/src/main/java/net/locode/platform/framework/logbook/TextOperationLogWriterImpl.java (TextOperationLogWriterImpl)
- TxtLogFile
- closeLogFile
- openLogFile
- writeLog

### locode-platform-core/src/main/java/net/locode/platform/framework/notification/EmailMessageSender.java (EmailMessageSender)
- addPart
- addTo
- getReceiverEmail
- sendEmail
- setAuthentication
- setContent
- setFrom
- setHostName
- setSmtpPort
- setSubject

### locode-platform-core/src/main/java/net/locode/platform/framework/notification/NotificationCenter.java (NotificationCenter)
- sendMessageAppointedType
- setDefaultSendType

### locode-platform-core/src/main/java/net/locode/platform/framework/notification/NotificationCenterImpl.java (NotificationCenterImpl)
- HashMap
- initDummyMsgSenders
- realSendMessage
- sendMessageAppointedType
- setDefaultSendType

### locode-platform-core/src/main/java/net/locode/platform/framework/session/CentitSessionRedisRepo.java (CentitSessionRedisRepo)
- deleteById
- findByPrincipalName
- kickSessionByName

### locode-platform-core/src/main/java/net/locode/platform/framework/session/CentitSessionRepo.java (CentitSessionRepo)
- kickSessionByName

### locode-platform-core/src/main/java/net/locode/platform/framework/session/CheckFailLogs.java (CheckFailLogs)
- CheckFailLog
- ConcurrentHashMap
- checkTimeInterval
- fetchTryTimes
- getHasTriedTimes
- setLockMinutes
- setMaxTryTimes

### locode-platform-core/src/main/java/net/locode/platform/framework/session/SessionDataUtils.java (SessionDataUtils)
- assertCurrentUser
- assertGetSessionUserCode
- clearSessionData
- getSessionLoginInfo
- getSessionUserCode
- setSessionLoginInfo
- setSessionUser

### locode-platform-core/src/main/java/net/locode/platform/framework/session/SmartHttpSessionResolver.java (SmartHttpSessionResolver)
- CookieHttpSessionIdResolver
- DefaultCookieSerializer
- HeaderHttpSessionIdResolver
- expireSession
- setCookiePath
- setCookieSerializer
- setSessionId

### locode-platform-core/src/main/java/net/locode/platform/framework/userunitengine/AbstractUserUnitFilterCalcContext.java (AbstractUserUnitFilterCalcContext)
- HashMap
- Lexer
- addAllRankParam
- addAllUnitParam
- addAllUserParam
- addRankParam
- addUnitParam
- addUserParam
- clearError
- clearParams
- getAWord
- getCurrPos
- getRank
- getVarTrans
- seekToRightBracket
- setCanAcceptOpt
- setVarTrans
- writeBackAWord

### locode-platform-core/src/main/java/net/locode/platform/framework/userunitengine/InnerUserUnitFilterCompileEngine.java (InnerUserUnitFilterCompileEngine)
- HashSet
- addGwRole
- addOptRole
- addUnit
- addUnitTag
- addUnitType
- addUnits
- addUserTag
- addUserType
- addUserUnitRelType
- addXzRole
- allParentUnits
- allSeriesUnits
- allSubUnits
- calcSimpleUnitExp
- getAWord
- getRank
- getUnitInfoByWord
- getUserInfoByWord
- getVarTrans
- makeUserUnitFilter
- mapVariable
- nextCode
- nullParentUnits
- nullSubUnits
- objects
- parentUnits
- prevCode
- seriesUnits
- setCanAcceptOpt
- setRankAllSub
- setRankAllTop
- setRankMinus
- setRankPlus
- setXzRank
- writeBackAWord

### locode-platform-core/src/main/java/net/locode/platform/framework/userunitengine/ObjectUserUnitTranslate.java (ObjectUserUnitTranslate)
- getParameterStringArray

### locode-platform-core/src/main/java/net/locode/platform/framework/userunitengine/SysUnitFilterEngine.java (SysUnitFilterEngine)
- ArrayList
- HashSet
- addAllUnitParam
- addUnit
- allParentUnits
- allSeriesUnits
- allSubUnits
- calcItemExp
- calcSimpleExp
- calcSingleExp
- calcSingleSystemUnitByExp
- calcSingleUnitByExp
- calcSystemUnitsByExp
- getAWord
- getUnitsByFilter
- makeUserUnitFilter
- nullParentUnits
- nullSubUnits
- parentUnits
- removeIf
- seekToRightBracket
- seriesUnits
- setVarTrans
- validateUnitsExp
- writeBackAWord

### locode-platform-core/src/main/java/net/locode/platform/framework/userunitengine/SysUserFilterEngine.java (SysUserFilterEngine)
- ArrayList
- HashMap
- HashSet
- LinkedList
- addAllRankParam
- addAllUnitParam
- addAllUserParam
- addRankParam
- addUserParam
- calcAllLeaderByUser
- calcItemExp
- calcSimpleExp
- calcSingleExp
- calcSystemOperators
- calcUnitLeaderByUser
- getAWord
- getUnitsByFilter
- getUsersByFilter
- getUsersByRoleAndUnit
- listAllUserInfo
- listAllUserUnits
- listRoleUsers
- listUserRoles
- makeUserUnitFilter
- removeIf
- seekToRightBracket
- setVarTrans
- validateRolesExp
- writeBackAWord

### locode-platform-core/src/main/java/net/locode/platform/framework/userunitengine/SystemUserUnitFilterCalcContext.java (SystemUserUnitFilterCalcContext)
- ArrayList
- getLabelValueMap
- getUnitInfoByWord
- getUserInfoByWord
- getUserRolesByTopUnit
- listAllUserInfo
- listAllUserUnits
- listRoleUsers
- listUserRoles

### locode-platform-core/src/main/java/net/locode/platform/framework/userunitengine/UserUnitFilterCalcContext.java (UserUnitFilterCalcContext)
- addAllRankParam
- addAllUnitParam
- addAllUserParam
- addRankParam
- addUnitParam
- addUserParam
- clearError
- clearParams
- getAWord
- getRank
- getUnitInfoByWord
- getUserInfoByWord
- getVarTrans
- listAllUserInfo
- listAllUserUnits
- listRoleUsers
- listUserRoles
- seekToRightBracket
- setCanAcceptOpt
- setVarTrans
- writeBackAWord

### locode-platform-core/src/main/java/net/locode/platform/framework/userunitengine/UserUnitFilterGene.java (UserUnitFilterGene)
- HashSet
- addGwRole
- addOptRole
- addUnit
- addUnitTag
- addUnitType
- addUnits
- addUserTag
- addUserType
- addUserUnitRelType
- addXzRole
- nextCode
- prevCode
- setRankAllSub
- setRankAllTop
- setRankMinus
- setRankPlus
- setXzRank

### locode-platform-core/src/main/java/net/locode/platform/framework/utils/BCrypt.java (BCrypt)
- c1
- char64
- checkpw
- clone
- crypt_raw
- decode_base64
- ekskey
- encipher
- encode_base64
- equalsNoEarlyReturn
- gensalt
- init_key
- isEqual
- j
- minor
- nextBytes
- o
- off
- roundsForLogRounds
- streamtoword
- streamtoword_bug
- streamtowords
- words
- x100
- x200
- x300

### locode-platform-core/src/main/java/net/locode/platform/framework/utils/ResourceLock.java (ResourceLock)
- ConcurrentHashMap
- lockResource
- releaseAll
- releaseLock
- setLockedTime

### locode-platform-core/src/main/java/net/locode/platform/im/config/WebSocketConfig.java (WebSocketConfig)
- addEndpoint
- configureMessageBroker
- enableSimpleBroker
- registerStompEndpoints
- setApplicationDestinationPrefixes
- setUserDestinationPrefix

### locode-platform-core/src/main/java/net/locode/platform/im/controller/ImGroupController.java (ImGroupController)
- addGroupMember
- addGroupMembers
- createResult
- deleteGroup
- getGroupById
- getList
- getSessionUserCode
- leaveGroup
- listGroupMembers
- listUserGroups
- removeGroupMember
- setCreator
- setGroupId
- setGroupType
- setLastUpdator

### locode-platform-core/src/main/java/net/locode/platform/im/controller/ImMessageController.java (ImMessageController)
- HashMap
- assertGetSessionUserCode
- countUnreadGroupMessages
- countUnreadMessages
- createResult
- getLastGroupMessage
- getSessionUserCode
- listGroupMessages
- listUnreadMessages
- markGroupMessagesAsRead

### locode-platform-core/src/main/java/net/locode/platform/im/controller/ImWebSocketController.java (ImWebSocketController)
- handleChatMessage
- handleGroupMessage
- sendChatMessage
- sendGroupMessage
- setContent
- setGroupId
- setMsgType
- setReceiver
- setSendTime
- setSender

### locode-platform-core/src/main/java/net/locode/platform/im/po/ImMessage.java (ImMessage)
- buildExtraParams
- fromNoticeMessage
- setContent
- setExtraParams
- setMsgId
- setMsgState
- setMsgType
- setSendTime
- setSender
- setSenderName

### locode-platform-core/src/main/java/net/locode/platform/im/service/impl/ImGroupManagerImpl.java (ImGroupManagerImpl)
- ArrayList
- ImGroupMember
- addGroupMember
- addGroupMembers
- deleteGroup
- getGroupById
- getGroupMember
- getUserByCode
- leaveGroup
- listGroupMemberUserCodes
- listGroupMembers
- listGroupsByUser
- listUserGroups
- removeAllGroupMembers
- removeGroupMember
- saveGroup
- searchGroupsByName
- setGroupId
- setGroupType
- setJoinTime

### locode-platform-core/src/main/java/net/locode/platform/im/service/impl/ImMessageManagerImpl.java (ImMessageManagerImpl)
- ArrayList
- countUnreadGroupMessages
- countUnreadMessages
- getLastGroupMessage
- getMessageById
- getUserByCode
- listGroupMemberUserCodes
- listGroupMessages
- listUnreadMessages
- markGroupMessagesAsRead
- markMessageAsRead
- markMessagesAsRead
- saveMessage
- sendChatMessage
- sendGroupMessage
- sendSystemMessage
- setContent
- setGroupId
- setMsgId
- setMsgState
- setMsgType
- setReadTime
- setReceiver
- setSendTime
- setSender
- setSenderName
- updateLastReadTime
- updateMessageState

### locode-platform-core/src/main/java/net/locode/platform/im/service/impl/ImMessageSenderImpl.java (ImMessageSenderImpl)
- convertAndSendToUser
- fromNoticeMessage
- markGroupMessagesAsRead
- sendChatMessage
- sendErrorFeedbackMessage
- sendGroupMessage
- sendOrPushUserMessage
- setContent
- setMsgType
- setReceiver
- setSender

### locode-platform-core/src/main/java/net/locode/platform/im/service/impl/OfflineMessagePusher.java (OfflineMessagePusher)
- Semaphore
- acquire
- buildExtraParams
- listUserActivityDevice
- pushV2
- release
- setCode
- setTimeZone

### locode-platform-core/src/main/java/net/locode/platform/page/controller/PageController.java (PageController)
- getPageDraft
- movePageToRecycleBin
- moveToRecycleBin
- publishPageDraft
- recoverFromRecycleBin
- recoverPageFromRecycleBin
- setLastUpdator

### locode-platform-core/src/main/java/net/locode/platform/page/service/impl/PageDefineManagerImpl.java (PageDefineManagerImpl)
- getPageDefine
- getPageDraft
- listPageDrafts
- listPageDraftsByModule
- listPagesByModuleId
- moveToRecycleBin
- publishPageDraft
- recoverFromRecycleBin
- savePageDraft
- setAppPageDefinition
- setDataStructure
- setDeleted
- setLastUpdator
- setModelComment
- setModuleId
- setPageDefinition
- setPageId
- setPageName
- setPageTag
- setPublishTime
- setSourceId

### locode-platform-core/src/main/java/net/locode/platform/pm/controller/HelpDocController.java (HelpDocController)
- assertUserCanEditDoc
- deleteHelpDoc
- getDocTree
- getHelpDoc
- setLastUpdator

### locode-platform-core/src/main/java/net/locode/platform/pm/po/HelpDoc.java (HelpDoc)
- compile

### locode-platform-core/src/main/java/net/locode/platform/pm/service/impl/HelpDocManagerImpl.java (HelpDocManagerImpl)
- ArrayList
- countChildrenDocs
- deleteHelpDoc
- fetchIndexer
- fetchSearcher
- fullSearch
- getDocTree
- getHelpDoc
- getHelpDocFile
- listHelpDocsByApplication
- moveDocsOrder
- obtainIndexer
- obtainSearcher
- setDocId
- setDocOrder
- storedAsTree
- updateDocOrder
- updateDocParent

### locode-platform-core/src/main/java/net/locode/platform/resource/controller/CheckRuleController.java (CheckRuleController)
- VariableFormula
- assertAnyTeamMember
- assertResourceAdmin
- createResult
- deleteCheckRule
- getCheckRule
- listRulesByFilter
- listRulesByTopUnitWithSystem
- setExtendFuncMap
- setLastUpdator
- setTrans

### locode-platform-core/src/main/java/net/locode/platform/resource/controller/DictionaryController.java (DictionaryController)
- ArrayList
- copyProperties
- createBeanMetaDataFromType
- createResult
- dataDictionary
- generateExcelStream
- getCatalogIncludeDataPiece
- getDataCatalog
- listDataCatalogs
- saveNewDataCatalog
- setCatalogCode
- setCreator
- setDataStatus
- setDataStyle
- setLastUpdator
- sortAsTree
- updateDataCatalog
- updateDataDictionaryPiece
- writeMessageJson

### locode-platform-core/src/main/java/net/locode/platform/resource/controller/I18nController.java (I18nController)
- createResult
- deleteI18nMessage
- listI18nMessages
- setLastUpdator

### locode-platform-core/src/main/java/net/locode/platform/resource/controller/MetaDataController.java (MetaDataController)
- HashMap
- MetaTable
- assertResourcePower
- assertTableListPower
- assertTablePower
- createRelations
- createResult
- getColumnReferenceData
- getDatabaseInfo
- getLabelValueMap
- getMetaColumn
- getMetaTable
- getTableInfo
- getTableInfoWithRelations
- listColumns
- listDatabaseTablesMetadata
- listMetaColumns
- listMetaRelation
- listMetaTables
- listRealTablesWithoutColumn
- metaRelation
- metaTables
- saveRelations
- searchMateTable
- setAutoCreateCondition
- setAutoCreateParam
- setAutoCreateRule
- setCheckRuleId
- setCheckRuleParams
- setCheckVersionField
- setColumnName
- setDeleteTagField
- setFulltextSearch
- setLastUpdator
- setLazyFetch
- setMandatory
- setReferenceData
- setReferenceType
- setSensitiveType
- setTableId
- setWriteOptLog
- sqlWizardMateData
- updateMetaColumn
- updateMetaColumns
- updateMetaTable

### locode-platform-core/src/main/java/net/locode/platform/resource/controller/MetaObjectController.java (MetaObjectController)
- assertResourcePower
- batchDeleteObject
- batchUpdateObject
- checkUserOptPower
- checkUserOptPowerByDB
- fetchColumnRefData
- getColumnRefDictionary
- getSessionLoginInfo
- getTableInfo
- listObjects
- pageQueryDatas
- pageQueryObjects
- queryDatas
- resolveTopUnit
- saveObject
- setPageNo
- setPageSize

### locode-platform-core/src/main/java/net/locode/platform/resource/controller/ResourceController.java (ResourceController)
- ResourceInfo
- assertResourceAdmin
- assertTenantUser
- createH2Database
- createResult
- delDataSource
- deleteResource
- deleteResourceInfo
- refreshDataSource
- setCreator
- setResourceId
- setResourceName
- setResourceType
- setResourceUrl
- updateResource

### locode-platform-core/src/main/java/net/locode/platform/resource/controller/RoleFormulaController.java (RoleFormulaController)
- assertAnyTeamMember
- assertResourceAdmin
- createResult
- deleteRoleFormula
- deleteRoleFormulaByCode
- saveRoleFormula
- setLastUpdator
- viewRoleFormulaUsers

### locode-platform-core/src/main/java/net/locode/platform/resource/controller/TableDesignController.java (TableDesignController)
- assertResourcePower
- createResult
- createSql
- deleteTableStruct
- getTableStruct
- listAllTables
- listDatabaseTables
- makeCreateSql
- publishDatabaseTables
- publishModuleTables
- publishSingleTable
- publishTable
- setLastUpdator
- translateLabel

### locode-platform-core/src/main/java/net/locode/platform/resource/po/MetaColumn.java (MetaColumn)
- getColumnLength
- getJavaType
- isLazyFetch
- mapToJavaType

### locode-platform-core/src/main/java/net/locode/platform/resource/po/MetaRelation.java (MetaRelation)
- HashMap
- containColumn
- fetchParentPk

### locode-platform-core/src/main/java/net/locode/platform/resource/po/MetaTable.java (MetaTable)
- ArrayList
- HashMap
- Lexer
- addColumn
- extraDeleteTag
- extraVersionFields
- fetchGeneratedKey
- findFieldByColumn
- findFieldByName
- getAWord
- mapSensitiveType
- setTableId

### locode-platform-core/src/main/java/net/locode/platform/resource/po/TableStruct.java (TableStruct)
- MetaTable
- SimpleTableField
- addColumn
- clearCreateSql
- colMap
- copyMetaTable
- createDDLOperations
- extraCreateSql
- fetchIndexes
- formMetaTable
- makeTableColumnComments
- mapColumnsType
- setColumnComment
- setColumnLength
- setColumnName
- setColumnOrder
- setColumnType
- setDefaultValue
- setFieldLabelName
- setFieldType
- setLastUpdator
- setMandatory
- setMaxLength
- setMetadataJson
- setPrimaryKey
- setResourceId
- setScale
- setTableComment
- setTableId
- setTableLabelName
- setTableType
- toTableJson

### locode-platform-core/src/main/java/net/locode/platform/resource/service/impl/DataCheckRuleManagerImpl.java (DataCheckRuleManagerImpl)
- fetchTableCheckRules
- listRulesByFilter
- listRulesByIds
- listRulesByTopUnitWithSystem

### locode-platform-core/src/main/java/net/locode/platform/resource/service/impl/DictionaryManagerImpl.java (DictionaryManagerImpl)
- RuntimeException
- fetchObjectReferences
- getCatalogIncludeDataPiece
- getDataCatalog
- listDataCatalogs
- mergeDictionaries
- saveNewDataCatalog
- setCatalogCode
- updateDataCatalog
- updateDataDictionaryPiece

### locode-platform-core/src/main/java/net/locode/platform/resource/service/impl/I18nMessageManagerImpl.java (I18nMessageManagerImpl)
- HashMap
- deleteI18nMessage
- listI18nMessages

### locode-platform-core/src/main/java/net/locode/platform/resource/service/impl/MetaDataCacheImpl.java (MetaDataCacheImpl)
- CachedMap
- MutablePair
- fetchObjectReference
- getCachedValue
- getResourceInfoById
- getTableInfo
- getTableInfoAll
- getTableInfoWithColumns
- getTableInfoWithParents
- getTableInfoWithRelations
- loadResourceInfo
- setLeft

### locode-platform-core/src/main/java/net/locode/platform/resource/service/impl/MetaDataManagerImpl.java (MetaDataManagerImpl)
- ArrayList
- ImmutableTriple
- MetaTable
- MetaTableCascade
- SimpleTableInfo
- addColumn
- addRelationTable
- addSyncData
- addSyncSingleTable
- columnComparator
- comparator
- compareMetaBetweenDbTables
- compareTwoList
- createRelation
- deleteObjectReference
- deleteObjectReferences
- deleteSyncData
- fetchMetaRelationDetail
- fetchMetaTableRelations
- fetchObjectReference
- fetchObjectReferences
- getDatabaseInfo
- getJdbcMetadata
- getList
- getMetaColumn
- getMetaRelationById
- getMetaRelationByName
- getMetaTable
- getMetaTableCascade
- getMetaTableWithRelations
- getObjectByProperties
- getResourceInfoById
- importRelationFromTableStore
- listAllMetaTables
- listAllMetaTablesWithDetail
- listDatabase
- listMetaColumns
- listMetaRelation
- listMetaTables
- listObjectsByPropertiesAsJson
- listRealTablesWithoutColumn
- listTables
- mergeObject
- saveObjectReference
- saveObjectReferences
- saveRelations
- searchMateTable
- setColumnOrder
- setColumns
- setDBSchema
- setDatabaseType
- setFieldLabelName
- setLastUpdator
- setRelationComment
- setRelationId
- setRelationName
- setResourceId
- setTableFields
- setTableId
- setTableInfo
- setTableLabelName
- setTableType
- syncDb
- syncSingleTable
- updateMetaColumn
- updateMetaTable
- updateSyncData

### locode-platform-core/src/main/java/net/locode/platform/resource/service/impl/MetaObjectServiceImpl.java (MetaObjectServiceImpl)
- ArrayList
- HashMap
- HashSet
- VariableFormula
- addExtendFunc
- buildFilterSql
- buildFilterSqlByPk
- buildGetCountSQL
- checkData
- checkFieldRule
- collectPartFields
- compareTwoList
- countPkColumn
- dto
- encodeBase64
- extraDeleteTag
- extraVersionFields
- fetchColumnRefData
- fetchConnect
- fetchGeneratedKey
- fetchObjectParent
- fetchObjectParentAndChildren
- fetchObjectParents
- fetchObjectPk
- fetchObjectReference
- fetchObjectReferences
- fetchParentPk
- findFieldByColumn
- findObjectsByNamedSqlAsJSON
- getLabelValueMap
- getObjectByProperties
- getObjectWithChildren
- getParents
- getTableInfo
- getTableInfoAll
- getTableInfoWithParents
- getTableInfoWithRelations
- innerSaveObject
- innerSoftDeleteObject
- mainObj
- makeNewObject
- makeObjectValueByGenerator
- makeTableCheckRules
- mapDtoToPo
- mapListPoToDto
- mergeObjectWithChildren
- pageQueryDatas
- pageQueryObjects
- paramDriverPageQueryObjects
- prepareObjectForSave
- printStackTrace
- q
- queryDatas
- registerExtendedCodeRepo
- replaceObjectsAsTabulation
- saveNewObjectAndFetchGeneratedKeys
- saveObject
- saveObjectWithChildren
- setDictionaryColumns
- setExpression
- setTotalRows
- setTrans
- softDeleteObjectWithChildren
- subTable
- updateObjectFields
- updateObjectWithChildren
- updateObjectWithChildrenCheckVersion

### locode-platform-core/src/main/java/net/locode/platform/resource/service/impl/ResourceInfoManagerImpl.java (ResourceInfoManagerImpl)
- deleteResource
- getResourceInfoById
- updateResource

### locode-platform-core/src/main/java/net/locode/platform/resource/service/impl/RoleFormulaManagerImpl.java (RoleFormulaManagerImpl)
- ArrayList
- addUnitParam
- addUserParam
- calcOperators
- calcUnitsByExp
- deleteRoleFormulaByCode
- listAllUserInfo
- listUserInfo
- mergeObject
- saveRoleFormula
- sortAsTree
- viewRoleFormulaUsers

### locode-platform-core/src/main/java/net/locode/platform/resource/service/impl/TableStructManagerImpl.java (TableStructManagerImpl)
- ArrayList
- ImmutablePair
- LinkedHashMap
- MetaPublishLog
- addColumn
- checkTableWellDefined
- checkViewWellDefined
- compareTwoList
- copyMetaTable
- copyProperties
- createDDLOperations
- currentTransactionStatus
- deleteTableStruct
- executeInTransaction
- extraCreateSql
- extraFieldAndTable
- extraReferenceRelations
- extraReferenceTables
- fetchObjectReferences
- findFieldByColumn
- findTableColumn
- findTableColumns
- getMetaTableWithColumnsById
- getTableByName
- getTableStruct
- listDatabaseTables
- listNeedPublishedTables
- makeAlterTableSqlList
- makeCreateSql
- mergeObject
- parseDDL
- publishDatabaseTables
- publishModuleTables
- publishTable
- retrieveTableStruct
- savePendingToMeta
- searchTableColumn
- setChangeScript
- setColumnComment
- setColumnLength
- setColumnName
- setColumnOrder
- setColumnType
- setColumns
- setDefaultValue
- setFieldLabelName
- setFieldType
- setLastUpdator
- setMandatory
- setPrimaryKey
- setPublishComment
- setPublishStatus
- setPublisher
- setRelationId
- setResourceId
- setScale
- setTableId
- statTables
- syncSingleTable

### locode-platform-core/src/main/java/net/locode/platform/resource/service/impl/TranslateColumnImpl.java (TranslateColumnImpl)
- translate
- translateGeneral
- translateLabel

### locode-platform-core/src/main/java/net/locode/platform/resource/transaction/AbstractDBConnectPools.java (AbstractDBConnectPools)
- ConcurrentHashMap
- closeConnect
- delDataSource
- getConnection
- refreshDataSource
- sleep

### locode-platform-core/src/main/java/net/locode/platform/resource/transaction/AbstractEsClientPools.java (AbstractEsClientPools)
- ElasticConfig
- fetchElasticClient
- setClusterName
- setMinScore
- setServerHostIp
- setServerHostPort

### locode-platform-core/src/main/java/net/locode/platform/resource/transaction/AbstractHttpContextCreator.java (AbstractHttpContextCreator)
- client
- closeHttpConnect
- createHttpClient
- createHttpConnect
- enableCookie
- enableSSL
- loginOpt
- timeout

### locode-platform-core/src/main/java/net/locode/platform/resource/transaction/AbstractRedisConnectPools.java (AbstractRedisConnectPools)
- ConcurrentHashMap
- closeConnect
- connect
- createRedisClient
- getRedisConnect

### locode-platform-core/src/main/java/net/locode/platform/resource/transaction/AbstractSourceConnectThreadHolder.java (AbstractSourceConnectThreadHolder)
- SourceConnectThreadLocal
- commitAll
- commitAllWork
- commitAndRelease
- fetchConnect
- fetchESClient
- fetchHttpContext
- fetchRedisClient
- getConnectThreadWrapper
- releaseAllConnect
- rollbackAll
- rollbackAllWork
- rollbackAndRelease
- set
- superRemove

### locode-platform-core/src/main/java/net/locode/platform/resource/transaction/MetadataJdbcTransactionAspect.java (MetadataJdbcTransactionAspect)
- commitAndRelease
- rollbackAndRelease

### locode-platform-core/src/main/java/net/locode/platform/resource/transaction/SourceConnectThreadLocal.java (SourceConnectThreadLocal)
- releaseAllConnect
- rollbackAllWork
- superRemove

### locode-platform-core/src/main/java/net/locode/platform/resource/transaction/SourceConnectThreadWrapper.java (SourceConnectThreadWrapper)
- ConcurrentHashMap
- closeClient
- closeConnect
- closeHttpConnect
- commitAllWork
- conn
- createHttpConnect
- fetchConnect
- fetchESClient
- fetchElasticClient
- fetchHttpContext
- fetchRedisClient
- getRedisConnect
- releaseAllConnect
- rollbackAllWork

### locode-platform-core/src/main/java/net/locode/platform/resource/utils/DataCheckResult.java (DataCheckResult)
- HashMap
- HashSet
- checkData
- makeTableCheckRules
- reset
- runCheckRule
- setLength

### locode-platform-core/src/main/java/net/locode/platform/resource/utils/SqlDictionaryMapSupplier.java (SqlDictionaryMapSupplier)
- HashMap
- fetchConnect

### locode-platform-core/src/main/java/net/locode/platform/resource/vo/MetaTableCascade.java (MetaTableCascade)
- ArrayList
- RefJoinColumn
- SqlColumn
- addRelationTable
- getJoinColumns
- setColumn
- setColumnType
- setJoinColumns
- setLeftColumn
- setRightColumn
- setTable
- setTableFields
- setTableId
- setTableInfo
- setTitle

### locode-platform-core/src/main/java/net/locode/platform/system/controller/AuthController.java (AuthController)
- c
- clearSessionData
- currentUserOptPowers
- currentUserPowerInfo
- generateCaptchaImage
- getSessionLoginInfo
- getUserOptPowers
- getUserPowerInfo
- setHeader
- userAutoLogin
- userLogin
- userLogout

### locode-platform-core/src/main/java/net/locode/platform/system/controller/GroupController.java (GroupController)
- checkUserCanManagerGroup
- createResult
- getUserGroupRole
- setCreator

### locode-platform-core/src/main/java/net/locode/platform/system/controller/LdapUserController.java (LdapUserController)
- assertTenantAdmin
- deleteDirectory
- deleteTenantUserDirectoryById
- getTenantUserDirectoryById
- listLoginUserDirectory
- saveTenantUserDirectory
- setCode
- setLastUpdator
- synchroniseDirectory
- updateTenantUserDirectory

### locode-platform-core/src/main/java/net/locode/platform/system/controller/OrganizeController.java (OrganizeController)
- assertOrganizeAdmin
- createResult
- getUserUnit
- listUnitInfosByParams
- setApplyState
- setCreator
- setLastUpdator

### locode-platform-core/src/main/java/net/locode/platform/system/controller/PersonalSettingController.java (PersonalSettingController)
- assertCurrentUser
- createUserTenant
- currentAppSetting
- fetchLoginUser
- getUserAppSetUp
- getUserByCode
- replyTenantInvite
- saveUserAppSetUp
- setCreator
- setInviterUserCode
- setNewPassword
- setOwnUser
- setSessionUser
- updateAppSetting

### locode-platform-core/src/main/java/net/locode/platform/system/controller/RolePowerController.java (RolePowerController)
- assertOrganizeAdmin
- getUserRoleById
- listRoleUserByRole
- listRolesByTopUnit
- listUserRoleInfoByUser
- setCreator
- setLastUpdator

### locode-platform-core/src/main/java/net/locode/platform/system/controller/TenantController.java (TenantController)
- createResult
- setCreator
- setTenantStatus

### locode-platform-core/src/main/java/net/locode/platform/system/controller/UserManagerController.java (UserManagerController)
- HashMap
- createResult
- deleteUser
- getUserByCode
- listUserTenants
- listUsersByProperties
- setCreator
- setLastUpdator
- setNewPassword

### locode-platform-core/src/main/java/net/locode/platform/system/po/UserUnit.java (UserUnit)
- setLastUpdator
- setPostRank

### locode-platform-core/src/main/java/net/locode/platform/system/service/impl/CachedDataSupplierImpl.java (CachedDataSupplierImpl)
- listAllUnitsByTenant
- listUserGroupsByTenant
- listUserRoles
- listUserRolesByTenant
- listUsersByProperties

### locode-platform-core/src/main/java/net/locode/platform/system/service/impl/CodeVerifyManagerImpl.java (CodeVerifyManagerImpl)
- VerifyCode
- checkCurrentSession
- getRandCode
- getUserByCode
- getUserByEmailId
- getUserByPhoneNumber
- saveVerifyCode
- sendConfirmationEmailCode
- sendConfirmationSmsCode
- sendEmail
- sendEmailVerificationCode
- sendRegisterEmailCode
- sendRegisterSmsCode
- sendSms
- sendSmsCode
- setRandCode
- setSendParams
- setSendTime
- setVerifyId

### locode-platform-core/src/main/java/net/locode/platform/system/service/impl/EnterpriseUserManagerImpl.java (EnterpriseUserManagerImpl)
- HashMap
- createUserEnv
- deleteTenantUserDirectoryById
- getTenantUserDirectoryById
- getUnitByWord
- getUserByUserWord
- isNewUser
- listLoginUserDirectory
- saveNewUnitInfo
- saveTenantUserDirectory
- saveUserInfo
- searchFilterWithLogin
- setAccessToken
- setLoginIp
- setSessionLoginInfo
- setSessionUser
- setUserUnitId
- updateTenantUserDirectory

### locode-platform-core/src/main/java/net/locode/platform/system/service/impl/OrganizeManagerImpl.java (OrganizeManagerImpl)
- ArrayList
- HashMap
- TreeNode
- addUnitJsonNode
- getUserUnit
- listSubUnitAsJSONArray
- listUnitInfosByCodes
- listUnitInfosByParams
- listUnitUsersByUnitCode
- listUsersByUnit
- mapUnitListToJsonArray
- mergeObject
- saveNewUnitInfo
- setApplyState
- setApplyTime
- setApplyType
- setChildren
- setUserUnitId

### locode-platform-core/src/main/java/net/locode/platform/system/service/impl/PersonalSettingManagerImpl.java (PersonalSettingManagerImpl)
- UserBindInfo
- closeUserAutoLoginClient
- createUserTenant
- deleteUserFromTenant
- deleteUserRoleByUserCode
- deleteUserUnitByUser
- getMember
- getUserAppSetUp
- getUserAppSetUpById
- listUserLoginInfo
- mergeObject
- replyTenantInvite
- saveUserAppSetUp
- setApplyRemark
- setApplyState
- setApplyTime
- setApplyType
- setBindId
- setBindTime
- setInfoType
- setUserUnitId

### locode-platform-core/src/main/java/net/locode/platform/system/service/impl/RolePowerManagerImpl.java (RolePowerManagerImpl)
- RolePower
- deleteRolePowersByRole
- deleteUserRoleById
- deleteUserRoleByRoleCode
- getUserRoleById
- listAllRoleByApplication
- listAllRoleByTenant
- listRoleUserByRole
- listRolesByTopUnit
- listUserRoleInfoByUser
- mergeObject
- setOptApiId

### locode-platform-core/src/main/java/net/locode/platform/system/service/impl/TenantManagerImpl.java (TenantManagerImpl)
- DataCatalog
- DataDictionary
- WorkGroup
- defaultDataCatalog
- deleteMember
- getMember
- initTenantDictionary
- listObjectsByParamsDriverSqlAsJson
- listUserTenants
- mergeObject
- saveDataDictionary
- saveNewUnitInfo
- saveUnitInfoByTenantInfo
- saveUserUnitByTenantAndUnit
- setAppNumberLimit
- setAuthDesc
- setCatalogCode
- setCatalogDesc
- setCatalogName
- setCatalogStyle
- setCatalogType
- setCreator
- setDataCode
- setDataOrder
- setDataSpaceLimit
- setDataStatus
- setDataStyle
- setDataValue
- setDatabaseNumberLimit
- setFieldDesc
- setFileSpaceLimit
- setGroupId
- setLastUpdator
- setPostRank
- setTenantStatus
- setUnitName
- setUnitNumberLimit
- setUnitOrder
- setUnitShortName
- setUnitWord
- setUseLimitTime
- setUserNumberLimit
- setUserOrder

### locode-platform-core/src/main/java/net/locode/platform/system/service/impl/UserAuthManagerImpl.java (UserAuthManagerImpl)
- closeAutoLogin
- fetchLoginInfo
- fetchLoginUser
- getHasTriedTimes
- getObjectByProperties
- getUserOptPowers
- getUserRolesByTopUnit
- listApiIdsByRoleCodesAndAppId
- setAccessToken
- setLoginIp
- setSessionLoginInfo
- setSessionUser
- updateLoginInfo
- userAutoLogin
- userLogin
- userLogout

### locode-platform-core/src/main/java/net/locode/platform/system/service/impl/UserInfoManagerImpl.java (UserInfoManagerImpl)
- checkLoginName
- deleteUser
- deleteUserFromTenant
- deleteUserRoleByUserCode
- deleteUserUnitByUser
- getMember
- getUserByCode
- listUserTenantCodes
- listUsersByCodes
- listUsersByProperties
- saveUserInfo
- setPwdExpiredTime
- setUserPin

### locode-platform-core/src/main/java/net/locode/platform/system/service/impl/WorkGroupManagerImpl.java (WorkGroupManagerImpl)
- deleteMember
- getMember

### locode-platform-core/src/main/java/net/locode/platform/workflow/commons/CreateFlowOptions.java (CreateFlowOptions)
- flowInst
- loadFromMap
- setFlowGroupId
- setModuleId
- setParentFlowInstId
- setParentNodeInstId
- setSkipFirstNode
- setTimeLimitStr
- timeLimit

### locode-platform-core/src/main/java/net/locode/platform/workflow/commons/FlowOptParamOptions.java (FlowOptParamOptions)
- HashMap
- addFlowOrganizes
- addFlowRoleUser
- addFlowRoleUsers
- addGlobalVariable
- addVariable
- clone
- currentUser
- duplicate
- loadFromMap
- loginDetail
- setClientLocale
- setDebugMode
- setFlowOrganizes
- setFlowRoleUsers
- setGlobalVariables
- setLockOptUser
- setLoginInfo
- setNextNodeUnit
- setNextNodeUsers
- setNodeOptUsers
- setNodeUnits
- setSessionUser
- setVariables
- setWorkUserCode
- translateMapType

### locode-platform-core/src/main/java/net/locode/platform/workflow/commons/SubmitOptOptions.java (SubmitOptOptions)
- loadFromMap

### locode-platform-core/src/main/java/net/locode/platform/workflow/controller/FlowDefineController.java (FlowDefineController)
- assertFlow
- createResult
- disableFlow
- enableFlow
- getFlowDefJson
- getFlowDraft
- getFlowInfo
- getFlowNodes
- getLastFlow
- getLastVersionFlowInfo
- listAllNoteType
- listFlowByModule
- listFlowForSelectedByModule
- listFlowVersions
- listRoleByType
- moveToRecycleBin
- publishFlow
- publishFlowDef
- recoverFromRecycleBin
- saveDraftFlowDefJson
- saveNewFlowDefine
- setLastUpdator
- updateFlowDefine

### locode-platform-core/src/main/java/net/locode/platform/workflow/controller/FlowEngineController.java (FlowEngineController)
- assertFlowByCode
- assertFlowInstanceByNode
- assertGetSessionUserCode
- createInstance
- deleteFlowOrganize
- deleteFlowOrganizeUnit
- deleteFlowWorkTeam
- deleteFlowWorkTeamUser
- getFlowInfo
- getFlowInstById
- getFlowStageByNodeInstId
- getLastVersionFlowInfo
- getNodeInstById
- listFlowNodeForCreate
- listFlowVariables
- listNodeInstanceByNodeCode
- nodeCanBeReclaim
- reclaimNode
- setClientLocale
- setSessionUser
- viewFlowOrganize
- viewFlowOrganizeByRole
- viewFlowOrganizeList
- viewFlowVariablesByVarName
- viewFlowVariablesByVarname
- viewFlowWorkTeam
- viewFlowWorkTeamByRole
- viewNodeVariable

### locode-platform-core/src/main/java/net/locode/platform/workflow/controller/FlowManagerController.java (FlowManagerController)
- HashMap
- activateInstance
- activateNodeInstance
- activizeFlowInstTimer
- activizeNodeInstTimer
- activizeNodeInstance
- assertFlow
- assertFlowInstanceByNode
- assertGetSessionUserCode
- assignNodeTask
- createResultMapDict
- deleteFlowInstById
- deleteFlowInstByIds
- forceCommit
- getFlowInfo
- getFlowInstById
- getFlowInstance
- getIntValue
- getLastVersionFlowInfo
- getNodeInstById
- listFlowActionLogs
- listFlowActiveNodes
- listFlowInstNodes
- listFlowInstance
- listFlowLogs
- listFlowWarningLogs
- listNodeActionLogs
- listNodeLogs
- listUserActionLogs
- listUserLogs
- putIfAbsent
- reStartFlow
- stopInstance
- suspendFlowInstTimer
- suspendInstance
- suspendNodeInstTimer
- suspendNodeInstance
- updateFlowInstModuleInfoAndUser
- updateFlowInstUnit
- updateNodeState
- upgradeFlowVersion
- viewFlowNodeInstance

### locode-platform-core/src/main/java/net/locode/platform/workflow/controller/FlowModuleController.java (FlowModuleController)
- createResult
- deleteFlowOrganizeDefine
- deleteFlowOrganizeDefineById
- deleteFlowRoleDefine
- deleteFlowStageDefine
- deleteFlowStageDefineById
- deleteFlowVariableDefine
- listFlowOrganizeDefines
- listFlowOrganizeDefinesForMap
- listFlowRoleDefines
- listFlowRoleDefinesForMap
- listFlowStageDefines
- listFlowStageDefinesForMap
- listFlowVariableDefines
- listFlowVariableDefinesForMap
- setTotalRows

### locode-platform-core/src/main/java/net/locode/platform/workflow/controller/FlowTaskController.java (FlowTaskController)
- createResultMapDict
- deleteRelegate
- deleteRoleRelegate
- listRelegateListByGrantee
- listRelegateListByGrantor
- listRelegateListByUser
- listUserCompleteTasks
- putIfAbsent

### locode-platform-core/src/main/java/net/locode/platform/workflow/controller/ViewFlowController.java (ViewFlowController)
- getFlowInfo
- getFlowInstById
- getLastVersionFlowInfo
- putIfAbsent

### locode-platform-core/src/main/java/net/locode/platform/workflow/dto/UserTask.java (UserTask)
- getCreatorCode
- getFlowCreateTime
- getFlowExpireTime
- getLastUpdateUser
- getNodeExpireTime
- getNodeOptType
- getNodeOptUrl
- getPromiseTime

### locode-platform-core/src/main/java/net/locode/platform/workflow/po/FlowInfo.java (FlowInfo)
- ArrayList
- addFlowNode
- addFlowTransition
- clearProperties
- getFirstNode
- ifNullCopyProperty
- listNodesByNodeCode
- newFlowNode
- newFlowTransition
- removeFlowNode
- removeFlowTransition

### locode-platform-core/src/main/java/net/locode/platform/workflow/po/FlowInstance.java (FlowInstance)
- ArrayList
- FlowStage
- HashMap
- HashSet
- addFlowStages
- calcSubmitSubNodeTokensByToken
- calcTokenGeneration
- clearProperties
- fetchTheMaxMultiNodeTokenInd
- findActiveSubNodeInstByToken
- findAllActiveSubNodeInstByToken
- findLastCompletedNodeInst
- findSameNodeInsts
- getActiveNodeInstances
- getFlowStageByCode
- getNearestOptNode
- getPareNodeInst
- getRunTraceNodeInstances
- getSameLevelNodeInstances
- getTrunkToken
- newFlowStages
- parseInteger
- removeFlowStages
- truncTokenGeneration

### locode-platform-core/src/main/java/net/locode/platform/workflow/po/FlowVariable.java (FlowVariable)
- ArrayList
- clearProperties

### locode-platform-core/src/main/java/net/locode/platform/workflow/po/NodeInfo.java (NodeInfo)
- clearProperties

### locode-platform-core/src/main/java/net/locode/platform/workflow/po/NodeInstance.java (NodeInstance)
- calcTokenGeneration
- calcTrunkToken
- clearProperties
- getParentToken
- getSuperGenerationToken
- getTrunkToken
- isTaskAssign
- setNodeInstId
- truncTokenGeneration

### locode-platform-core/src/main/java/net/locode/platform/workflow/po/RoleRelegate.java (RoleRelegate)
- getExpireTime
- getGrantDesc

### locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl/CallDdeApiImpl.java (CallDdeApiImpl)
- DefaultJSONTransformDataSupport
- directCallApi

### locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl/FlowDefineImpl.java (FlowDefineImpl)
- FlowIdMap
- HashMap
- HashSet
- checkFlowDef
- createFlowDefByJSON
- deleteFlowByCode
- disableFlow
- enableFlow
- getAllVersionFlowsByCode
- getCommonModule
- getFlowDefJson
- getFlowDefineById
- getFlowDefineWithReferencesById
- getFlowInfo
- getLastVersionFlowByCode
- getLastVersionFlowInfo
- listAllNoteType
- listFlowByModule
- listFlowForSelectedByModule
- listFlowMapByModules
- listFlowViewByModule
- listRoleByType
- moveToRecycleBin
- nodeId
- publishFlowDef
- recoverFromRecycleBin
- registerDictionary
- registerExtendedCodeRepo
- resetNodeTransIdToJSON
- saveDraftFlowDefJson
- saveNewFlowDefine
- saveObjectReferences
- setEndNodeId
- setExpireCallApi
- setExpireOpt
- setFirstNodeId
- setFlowClass
- setFlowDesc
- setFlowJsonDesc
- setFlowName
- setFlowPublishTime
- setFlowState
- setModuleId
- setNodeId
- setPowerExp
- setRoleType
- setSourceId
- setStartNodeId
- setTimeLimit
- setTransId
- setUnitExp
- setWarningParam
- transJson
- updateFlowDefine

### locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl/FlowEngineImpl.java (FlowEngineImpl)
- ArrayList
- HashMap
- HashSet
- LeftRightPair
- VariableFormula
- addFlowStages
- addUnitParam
- addUserParam
- calcNodeUnitAndOperator
- calcOperators
- calcSubmitSubNodeTokensByToken
- calcUnitsByExp
- canSubmit
- checkGrantee
- checkTaskGrantor
- closeNodeInstanceInside
- createFlowInst
- createInstance
- createInstanceInside
- createNodeInst
- createVariableTranslate
- endFlowInstance
- endInstance
- fetchObjectReference
- fetchTheMaxMultiNodeTokenInd
- findAllActiveSubNodeInstByToken
- findLastCompletedNodeInst
- flowInst
- forceCommit
- getActiveNodeInstances
- getEventByFlowEvent
- getFirstNode
- getFlowDefineWithReferencesById
- getFlowInstById
- getFlowInstanceWithNodeInfo
- getFlowStageByCode
- getFlowStageByNodeInstId
- getNearestOptNode
- getNodeInputTrans
- getNodeInstById
- getNodeTrans
- getObjectByProperties
- getPareNodeInst
- getStageDefineById
- getUsersByRoleAndUnit
- getWorkUserCode
- listAllFlowInstByOptTag
- listFlowNodeForCreate
- listFlowWarning
- listNodeByNodecode
- listNodeInstanceByNodeCode
- listTeamUserByRole
- mergeObject
- newFlowStages
- nodeCanBeReclaim
- parseInteger
- reStartFlow
- reclaimNode
- removeIf
- resetFlowToThisNode
- runFlowScript
- saveNewEvent
- saveValueAndRoleInOptions
- selectNextNodeByNodeId
- selectOptNodeTransition
- selectTransitions
- setDeadlineTime
- setEventName
- setEventParam
- setExtendFuncMap
- setFlowGroupId
- setFlowOptId
- setFlowOptName
- setFlowOptTag
- setFlowVarTrans
- setGrantor
- setInnerVariable
- setIsSubInst
- setLastUpdator
- setModuleId
- setNewValue
- setNodeInst
- setNodeInstId
- setOptResult
- setOptState
- setOptTime
- setPreInstId
- setPreNodeInstId
- setPrevNodeInstId
- setSenderUser
- setSubFlowInstId
- setTimerStatus
- setTrans
- setTransPath
- setVarTrans
- setWarningTime
- submitOptInside
- submitToNextOptNode
- submitToNextRouterNode
- truncTokenGeneration
- updateFlowInstModuleInfo
- updtNodeInstParam

### locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl/FlowEventManagerImpl.java (FlowEventManagerImpl)
- getEventByFlowEvent
- getObjectByProperties
- listEventForOpt
- saveNewEvent

### locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl/FlowInstManagerImpl.java (FlowInstManagerImpl)
- ArrayList
- HashMap
- activateInstance
- activizeFlowInstTimer
- activizeNodeInstTimer
- activizeNodeInstance
- addAttribute
- addElement
- asXML
- assignFlowWorkTeamByNode
- assignNodeTask
- calcDateTimeSpan
- checkUpgradeFlowVersion
- createDocument
- deleteFlowInstById
- deleteFlowInstByIds
- deleteFlowOrganize
- deleteFlowOrganizeById
- deleteFlowWorkTeam
- forceDissociateRuning
- getFlowDefineWithReferencesById
- getFlowOrganizeById
- getObjectByProperties
- innerUpgradeFlowVersion
- listFlowActionLogs
- listFlowActiveNodes
- listFlowInstByTimerStatus
- listFlowInstNodes
- listFlowInstance
- listFlowOrganize
- listFlowVariables
- listNodeActionLogs
- listNodeInstByState
- listNodeInstByTimerStatus
- listObjectsByPropertiesAsJson
- listPauseTimerFlowInst
- listPauseTimerNodeInst
- listUserActionLogs
- mergeObject
- resetFlowTimelimt
- resetNodeTimelimt
- resetStageTimeLimit
- setAuthDesc
- setDeadlineTime
- setLastUpdator
- setOptUrl
- setPauseTime
- setRoleType
- setTimerStatus
- setTotalRows
- setVarType
- setVarValue
- setWarningTime
- stopInstance
- suspendFlowInstTimer
- suspendInstance
- suspendNodeInstTimer
- suspendNodeInstance
- updateFlow
- updateFlowInstModuleInfoAndUser
- updateFlowInstUnit
- updateFlowInstanceTeamAndVar
- updateFlowWorkTeam
- updateInstanceState
- updateNodeInstState
- updateNodeInstUnit
- updateNodeRoleInfo
- updateNodeState
- updateNodeStateById
- updtFlowInstInfo
- upgradeFlowVersion
- viewFlowNodeInstance
- viewFlowOrganize
- viewFlowOrganizeList
- viewFlowVariablesByVarName
- viewFlowWorkTeam
- viewNodeVariable

### locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl/FlowModuleManagerImpl.java (FlowModuleManagerImpl)
- deleteFlowOrganizeDefineById
- deleteFlowRoleDefine
- deleteFlowRoleDefineById
- deleteFlowStageDefineById
- deleteFlowVariableDefine
- deleteFlowVariableDefineById
- getCommonModule
- listFlowOrganizeDefines
- listFlowOrganizeDefinesForMap
- listFlowRoleDefines
- listFlowRoleDefinesForMap
- listFlowStageDefines
- listFlowStageDefinesForMap
- listFlowVariableDefines
- listFlowVariableDefinesForMap

### locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl/FlowScriptRunTimeImpl.java (FlowScriptRunTimeImpl)
- ArrayList
- HashMap
- LeftRightPair
- VariableFormula
- closeAllIsolatedNodes
- closeAllOtherNodes
- closeNodeInstanceInside
- closeNodes
- deleteFlowOrganize
- deleteFlowWorkTeam
- endFunction
- endInstance
- fetchObjectReference
- getAFunctionParam
- getActiveNodeInstances
- getAllFunctionParams
- runFlowScript
- runWorkflowFunction
- saveNewEvent
- seekToRightBracket
- setEventName
- setEventParam
- setInnerVariable
- setLastUpdator
- setSenderUser
- setTrans
- skipAOperand
- skipAWord
- writeBackAWord

### locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl/FlowTaskManagerImpl.java (FlowTaskManagerImpl)
- ArrayList
- HashMap
- assert
- deleteOptRelegate
- deleteRoleRelegate
- getNodeTaskInfo
- getRoleRelegateById
- getUsersByRoleAndUnit
- innerMoveUserTaskTo
- listNodeInstByState
- listRelegateListByUser
- listUserCompleteTasks
- listUserCompletedTask
- pretreatment
- setLastUpdator
- setModuleId
- setRelegateId
- setRelegateStatus
- setRelegateTime
- setRoleType

### locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl/FlowTimedTaskImpl.java (FlowTimedTaskImpl)
- ArrayList
- FlowWarning
- countActiveTimerNodeByFlowStage
- directCallApi
- doFlowAlertWarning
- doFlowExpiredOpt
- doFlowTimerJob
- doNodeAlertWarning
- doNodeExpiredOpt
- doStageAlertWarning
- doStageExpiredOpt
- doTimerSyncNodeEvent
- fetchObjectReference
- getFlowDefineWithReferencesById
- getStageDefineById
- listActiveTimerNodeByFlow
- listActiveTimerNodeByFlowStage
- listEventForOpt
- listExpireFlowInstance
- listExpireNodeInstance
- listExpireStageInstance
- listNeedSubmitSyncNodeInstance
- listNodeInstByState
- listWarningFLowInstance
- listWarningNodeInstance
- listWarningStageInstance
- runEventTask
- setModuleId
- setNodeInstId
- setObjType
- setOptResult
- setOptState
- setOptTime
- setSendUsers
- setStageCode
- setTimerStatus
- setWarningMsg
- setWarningTime
- setWarningType
- updtFlowTimerStatus
- updtNodeTimerStatus
- updtStageTimerStatus

### locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl/ViewFlowManagerImpl.java (ViewFlowManagerImpl)
- jsonObject
- listNodeInstances
- putIfAbsent

### locode-platform-core/src/main/java/net/locode/platform/workflow/service/utils/FlowOptUtils.java (FlowOptUtils)
- ArrayList
- HashMap
- calcDateTimeSpan
- calcOperators
- calcUnitsByExp
- createFlowInst
- createNodeInst
- createVariableTranslate
- endInstance
- listFlowDefaultVariables
- listFlowVariables
- listNodesByNodeCode
- listUserRoles
- setDeadlineTime
- setFlowOrganizes
- setFlowVariables
- setFlowWorkTeam
- setInnerVariable
- setIsSubInst
- setLastUpdator
- setModuleId
- setNewNodeInstTimelimit
- setNewValue
- setNodeId
- setPreInstId
- setPreNodeInstId
- setPrevNodeInstId
- setRoleType
- setStageCode
- setTimeSpan
- setTimerStatus
- setWarningTime
- viewFlowOrganize
- viewFlowWorkTeam

### locode-platform-core/src/main/java/net/locode/platform/workflow/service/utils/FlowVariableTranslate.java (FlowVariableTranslate)
- ArrayList
- HashMap
- HashSet
- castObjectToSet
- collectNodeUnitsAndUsers
- findFlowTeam
- listTeamUserByRole
- objectToStringSet
- removeFLowVariable
- removeInnerVariable
- setInnerVariable

### locode-platform-core/src/main/java/net/locode/platform/workflow/service/utils/UserUnitCalcEngine.java (UserUnitCalcEngine)
- calcOperators
- calcSingleUnitByExp
- calcUnitsByExp
