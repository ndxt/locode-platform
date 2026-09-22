// ---------------------------------------------------------------------------
// Gateway Node Contracts — unified ComponentContract definitions
// ---------------------------------------------------------------------------

import {
  defineContractProps,
  type ComponentContract,
  type ContractProps,
  type PortDataType,
} from '../../types/contract';
import { gatewayCommonNodeProps } from './props';

/** Port data type display colors */
export const PORT_TYPE_COLORS: Record<PortDataType, string> = {
  any: '#94a3b8',
  string: '#22c55e',
  number: '#3b82f6',
  boolean: '#f59e0b',
  object: '#8b5cf6',
  array: '#ec4899',
  void: '#6b7280',
};

/** All gateway node component types */
export type GatewayComponentType =
  | 'Gateway.Start'
  | 'Gateway.End'
  | 'Gateway.Metadata'
  | 'Gateway.SqlQuery'
  | 'Gateway.Branch'
  | 'Gateway.LoopStart'
  | 'Gateway.LoopEnd'
  | 'Gateway.LoopBreak'
  | 'Gateway.LoopContinue'
  // Database
  | 'Gateway.Query'
  | 'Gateway.Update'
  | 'Gateway.SqlRun'
  | 'Gateway.SqlWrite'
  | 'Gateway.Commit'
  // Analysis / Data hub
  | 'Gateway.SqlAnalyze'
  | 'Gateway.SchemaInspect'
  | 'Gateway.RecordMatch'
  | 'Gateway.JobContext'
  | 'Gateway.JobSubmit'
  | 'Gateway.JobDependency'
  | 'Gateway.JobRunQuery'
  | 'Gateway.JobRunControl'
  // HTTP / Module
  | 'Gateway.Http'
  | 'Gateway.CallModule'
  // Data processing
  | 'Gateway.DefineData'
  | 'Gateway.Map'
  | 'Gateway.Filter'
  | 'Gateway.Append'
  | 'Gateway.Desensitize'
  | 'Gateway.Assignment'
  | 'Gateway.Check'
  | 'Gateway.Stat'
  | 'Gateway.InterLine'
  | 'Gateway.CrossTable'
  | 'Gateway.Sort'
  | 'Gateway.SortAsTree'
  | 'Gateway.ToTree'
  | 'Gateway.Join'
  | 'Gateway.Union'
  | 'Gateway.Intersect'
  | 'Gateway.Minus'
  | 'Gateway.Compare'
  | 'Gateway.Script'
  | 'Gateway.Encrypt'
  | 'Gateway.Decipher'
  | 'Gateway.Signature'
  | 'Gateway.HtmlParse'
  // ES / Redis
  | 'Gateway.EsQuery'
  | 'Gateway.EsWrite'
  | 'Gateway.RedisRead'
  | 'Gateway.RedisWrite'
  // File
  | 'Gateway.ExcelIn'
  | 'Gateway.ExcelOut'
  | 'Gateway.Zip'
  | 'Gateway.Report'
  | 'Gateway.MarkShade'
  | 'Gateway.QrCode'
  | 'Gateway.FileLoad'
  | 'Gateway.FileSave'
  | 'Gateway.FileDelete'
  | 'Gateway.FileAuth'
  | 'Gateway.ChartImage'
  | 'Gateway.ToPdf'
  | 'Gateway.FtpUpload'
  | 'Gateway.FtpDownload'
  | 'Gateway.FileCheck'
  | 'Gateway.FileMerge'
  | 'Gateway.CsvRead'
  | 'Gateway.CsvWrite'
  | 'Gateway.ObjRead'
  | 'Gateway.ObjWrite'
  | 'Gateway.SqliteOut'
  | 'Gateway.SqliteIn'
  // Workflow
  | 'Gateway.CreateFlow'
  | 'Gateway.SubmitFlow'
  | 'Gateway.TaskList'
  | 'Gateway.TaskManager'
  | 'Gateway.FlowRuntime'
  | 'Gateway.FlowStatus'
  | 'Gateway.FlowDispatch'
  | 'Gateway.FlowScript'
  | 'Gateway.FlowQuery'
  | 'Gateway.FlowStats'
  | 'Gateway.FlowView'
  // System
  | 'Gateway.UnitFilter'
  | 'Gateway.UserFilter'
  | 'Gateway.UserManager'
  | 'Gateway.UnitManager'
  | 'Gateway.UserRoleM'
  | 'Gateway.UserUnitM'
  | 'Gateway.UserRoleQ'
  | 'Gateway.BasicDataMigration'
  | 'Gateway.UserUnitQ'
  | 'Gateway.Dictionary'
  | 'Gateway.Notice'
  | 'Gateway.LogWrite'
  | 'Gateway.LogQuery'
  | 'Gateway.SerialNumber'
  | 'Gateway.SessionData'
  | 'Gateway.WorkCalendar';

export interface GatewayNodeContract extends ComponentContract {
  componentType: GatewayComponentType;
  /** Backend node type sent to the server */
  nodeType: string;
  /** Frontend kind used as the React Flow node type and palette key (defaults to nodeType) */
  kind?: string;
}

export function mergeGatewayNodeProps(props: ContractProps | undefined): ContractProps {
  const focusedProps = defineContractProps(props);
  const focusedKeys = new Set(focusedProps.map((entry) => entry.key));
  const commonProps = defineContractProps(gatewayCommonNodeProps).filter(
    (entry) => !focusedKeys.has(entry.key),
  );
  return [...focusedProps, ...commonProps];
}
