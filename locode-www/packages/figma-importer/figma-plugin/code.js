const ASSET_NODE_TYPES = new Set(['VECTOR', 'BOOLEAN_OPERATION', 'STAR', 'LINE', 'POLYGON']);

figma.showUI(__html__, { width: 360, height: 220, themeColors: true });

figma.ui.onmessage = (message) => {
  if (message?.type === 'done') {
    figma.closePlugin();
  }
};

void exportSelection();

async function exportSelection() {
  const [root] = figma.currentPage.selection;
  if (!root) {
    figma.notify('Select one frame or layer to export.');
    figma.ui.postMessage({
      type: 'error',
      message: 'Select one frame or layer in Figma, then run the plugin again.',
    });
    return;
  }

  try {
    const figmaJson = await root.exportAsync({ format: 'JSON_REST_V1' });
    const assetNodes = collectAssetNodes(root);
    const assets = [];
    const files = {};

    for (const node of assetNodes) {
      const path = `assets/${safeFilePart(node.id)}.svg`;
      const bytes = await node.exportAsync({ format: 'SVG' });
      files[path] = Array.from(bytes);
      assets.push({
        kind: 'node',
        nodeId: node.id,
        path,
        mimeType: 'image/svg+xml',
        width: numberOrUndefined(node.width),
        height: numberOrUndefined(node.height),
      });
    }

    figma.ui.postMessage({
      type: 'export-package',
      fileName: `${safeFilePart(root.name || 'figma-import')}.figma-import.zip`,
      figma: figmaJson,
      assets,
      files,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    figma.notify(`Locode export failed: ${message}`, { error: true });
    figma.ui.postMessage({ type: 'error', message });
  }
}

function collectAssetNodes(root) {
  const nodes = [];
  if (shouldExportAsset(root)) {
    nodes.push(root);
  }
  if (typeof root.findAll === 'function') {
    nodes.push(...root.findAll(shouldExportAsset));
  }
  return nodes;
}

function shouldExportAsset(node) {
  if (node.visible === false) {
    return false;
  }
  return ASSET_NODE_TYPES.has(node.type) || hasImageFill(node);
}

function hasImageFill(node) {
  const fills = node.fills;
  return (
    Array.isArray(fills) && fills.some((fill) => fill.visible !== false && fill.type === 'IMAGE')
  );
}

function numberOrUndefined(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function safeFilePart(value) {
  return (
    String(value || 'node')
      .trim()
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 80) || 'node'
  );
}
