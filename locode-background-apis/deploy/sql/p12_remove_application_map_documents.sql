-- 应用地图（applicationMap）功能清除：删除 F_APPLICATION_DOCUMENT 中的存量地图文档
-- 背景：应用地图功能已整体下线（后端 API、前端 UI、AI Agent 工具链同步移除），
--       方案见 document/system/process/app-map/app-map-removal-plan.md。
-- 说明：F_APPLICATION_DOCUMENT 表本身保留，plan/requirement/tableDesign/workspace/testStats/ontology
--       等其他 docType 仍在使用；仅 DOC_TYPE='applicationMap' 的单例文档（每应用最多一行）成为死数据。
--       该行为系统生成的设计期草稿，无业务引用，直接物理删除。

DELETE FROM F_APPLICATION_DOCUMENT WHERE DOC_TYPE = 'applicationMap';
