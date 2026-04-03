import { defineEditorPlugin, type EditorPluginManifest } from '@shenbi/editor-plugin-api';

export function createLogicFlowPlugin(): EditorPluginManifest {
  return defineEditorPlugin({
    id: 'shenbi.plugin.logic-flow',
    name: '可视化逻辑交互流插件',
    contributes: {
      // If we extract it entirely from Console, we could register a console panel here.
      // But for now, we leave the hardcoded injection in Console.tsx and just provide the components.
    },
  });
}
