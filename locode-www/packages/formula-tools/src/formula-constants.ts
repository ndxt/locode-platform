import { formulaToolsText } from './i18n';
export const FORMULA_QUICK_VARIABLES = [
  {
    key: 'L',
    get label() {
      return formulaToolsText('lastExecutionNode');
    },
    tone: 'blue',
    get description() {
      return formulaToolsText('lTheUserOrOrganizationThatLast');
    },
  },
  {
    key: 'P',
    get label() {
      return formulaToolsText('previousNode');
    },
    tone: 'green',
    get description() {
      return formulaToolsText('pTheUserOrOrganizationOfThe');
    },
  },
  {
    key: 'C',
    get label() {
      return formulaToolsText('initiator');
    },
    tone: 'orange',
    get description() {
      return formulaToolsText('cTheUserOrOrganizationSuppliedIn');
    },
  },
  {
    key: 'F',
    get label() {
      return formulaToolsText('currentNodeOrganization');
    },
    tone: 'purple',
    get description() {
      return formulaToolsText('fTheWorkflowUserAndOrganization');
    },
  },
  {
    key: 'N',
    get label() {
      return formulaToolsText('currentNodeResult');
    },
    tone: 'cyan',
    get description() {
      return formulaToolsText('nTheResultOfTheNodeOrganization');
    },
  },
] as const;

export const FORMULA_SYNTAX_ROWS = [
  {
    syntax: 'itemExp',
    get description() {
      return formulaToolsText('combineExpressionsWithORANDAndNOT');
    },
  },
  {
    get syntax() {
      return formulaToolsText('dOrganizationExpression');
    },
    get description() {
      return formulaToolsText('filterByOrganizationCode');
    },
  },
  {
    get syntax() {
      return formulaToolsText('pOrganizationExpression');
    },
    get description() {
      return formulaToolsText('filterByPrimaryOrganizationCode');
    },
  },
  {
    get syntax() {
      return formulaToolsText('dTRoleCode');
    },
    get description() {
      return formulaToolsText('filterByOrganizationTypeMultipleConstantsAre');
    },
  },
  {
    get syntax() {
      return formulaToolsText('dLRoleCode');
    },
    get description() {
      return formulaToolsText('filterByOrganizationTagMultipleConstantsAre');
    },
  },
  {
    get syntax() {
      return formulaToolsText('gWRoleCode');
    },
    get description() {
      return formulaToolsText('filterByPositionMultipleConstantsAreAllowed');
    },
  },
  {
    get syntax() {
      return formulaToolsText('xZRoleCode');
    },
    get description() {
      return formulaToolsText('filterByAdministrativeRoleMultipleConstantsAre');
    },
  },
  {
    syntax: 'R(U) / R(U-) / R(U--)',
    get description() {
      return formulaToolsText('filterByAdministrativeRoleLevel');
    },
  },
  {
    get syntax() {
      return formulaToolsText('uUserVariableUserCode');
    },
    get description() {
      return formulaToolsText('filterByUserCodeVariablesOrConstants');
    },
  },
  {
    get syntax() {
      return formulaToolsText('uTUserType');
    },
    get description() {
      return formulaToolsText('filterByUserTypeMultipleConstantsAre');
    },
  },
  {
    get syntax() {
      return formulaToolsText('uLUserTag');
    },
    get description() {
      return formulaToolsText('filterByUserTagMultipleConstantsAre');
    },
  },
  {
    get syntax() {
      return formulaToolsText('rOSystemRoleCode');
    },
    get description() {
      return formulaToolsText('filterByUserRoleMultipleConstantsAre');
    },
  },
] as const;
