import { workflowText } from '../i18n';
import type { ExpressionFunctionItem } from '@shenbi/expression-tools';

export const flowExpressionFunctions: ExpressionFunctionItem[] = [
  {
    get title() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.title.setTemporaryVariableSetvalue',
      );
    },
    label: 'setValue',
    get info() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.info.setATemporaryVariableSetvalueVariablenameValueTemporary',
      );
    },
    key: '1-1',
  },
  {
    get title() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.title.saveVariableSavevalue',
      );
    },
    label: 'saveValue',
    get info() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.info.saveAVariableSavevalueVariablenameValueUnlikeTemporary',
      );
    },
    key: '1-2',
  },
  {
    get title() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.title.saveGlobalVariableSaveglobalvalue',
      );
    },
    label: 'saveGlobalValue',
    get info() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.info.saveAGlobalVariableSaveglobalvalueVariablenameValueGlobal',
      );
    },
    key: '1-2-3',
  },
  {
    get title() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.title.saveParentVariableSavesupervalue',
      );
    },
    label: 'saveSuperValue',
    get info() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.info.saveAParentVariableSavesupervalueVariablenameValueParent',
      );
    },
    key: '1-3',
  },
  {
    get title() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.title.setNextNodeOperatorSetnextoptuser',
      );
    },
    label: 'setNextOptUser',
    get info() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.info.setTheNextInteractiveNodeSOperatorSetnextoptuser',
      );
    },
    key: '1-4',
  },
  {
    get title() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.title.closeNodesClosenodes',
      );
    },
    label: 'closeNodes',
    get info() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.info.closeActiveNodesInTheCurrentWorkflowBy',
      );
    },
    key: '1-5',
  },
  {
    get title() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.title.closeIsolatedNodesCloseallisolatednodes',
      );
    },
    label: 'closeAllIsolatedNodes',
    get info() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.info.closeAllActiveIsolatedNodesInTheCurrent',
      );
    },
    key: '1-6',
  },
  {
    get title() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.title.closeOtherNodesCloseallothernodes',
      );
    },
    label: 'closeAllOtherNodes',
    get info() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.info.closeAllActiveNodesInOtherBranchesOf',
      );
    },
    key: '1-7',
  },
  {
    get title() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.title.deleteWorkTeamRoleDeleteflowworkteam',
      );
    },
    label: 'deleteFlowWorkTeam',
    get info() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.info.removePersonnelFromAWorkTeamRoleDeleteflowworkteam',
      );
    },
    key: '1-8',
  },
  {
    get title() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.title.assignWorkTeamRoleAssignflowworkteam',
      );
    },
    label: 'assignFlowWorkTeam',
    get info() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.info.assignOneOrMoreUsersToAWork',
      );
    },
    key: '1-9',
  },
  {
    get title() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.title.deleteWorkflowOrganizationDeletefloworganize',
      );
    },
    label: 'deleteFlowOrganize',
    get info() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.info.removeTheOrganizationAssignedToAWorkflowRole',
      );
    },
    key: '1-10',
  },
  {
    get title() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.title.assignWorkflowOrganizationAssignfloworganize',
      );
    },
    label: 'assignFlowOrganize',
    get info() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.info.assignOneOrMoreOrganizationsToAWorkflow',
      );
    },
    key: '1-11',
  },
  {
    get title() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.title.sendWorkflowEventEvent',
      );
    },
    label: 'event',
    get info() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.info.sendAnEventToTheCurrentWorkflowEvent',
      );
    },
    key: '1-12',
  },
  {
    get title() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.title.sendParentWorkflowEventParentevent',
      );
    },
    label: 'parentEvent',
    get info() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.info.sendAnEventToTheParentWorkflowParentevent',
      );
    },
    key: '1-13',
  },
  {
    get title() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.title.sendNotificationSendmessage',
      );
    },
    label: 'sendMessage',
    get info() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.info.sendANotificationToOneOrMoreUsers',
      );
    },
    key: '1-14',
  },
  {
    get title() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.title.pauseTimerSuspendtimer',
      );
    },
    label: 'suspendTimer',
    get info() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.info.pauseTheCurrentWorkflowTimerExampleSuspendtimer',
      );
    },
    key: '1-15',
  },
  {
    get title() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.title.resumeTimerActivizetimer',
      );
    },
    label: 'activizeTimer',
    get info() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.info.resumeTheCurrentWorkflowTimerExampleActivizetimer',
      );
    },
    key: '1-16',
  },
  {
    get title() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.title.resetTimeLimitResettimelimit',
      );
    },
    label: 'resetTimeLimit',
    get info() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.info.resetTheCurrentWorkflowTimeLimitResettimelimitNewtimelimit',
      );
    },
    key: '1-17',
  },
  {
    get title() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.title.conditionalExecutionRunif',
      );
    },
    label: 'runIf',
    get info() {
      return workflowText(
        'flowexpressionfunctions.flowExpressionFunctions.info.conditionalExecutionRunifConditionStatementaStatementbRunStatementa',
      );
    },
    key: '1-21',
  },
];
