# Locode Figma Export Plugin

This folder contains a minimal development Figma plugin that exports the currently selected frame or layer into the package shape consumed by `@shenbi/figma-importer`.

## Install for development

1. Open Figma.
2. Go to `Plugins > Development > Import plugin from manifest...`.
3. Select `packages/figma-importer/figma-plugin/manifest.json`.
4. Select one frame or layer and run `Locode Figma Import Export`.

The plugin downloads `<selection>.figma-import.zip`.

## Package contract

The zip file contains:

- `figma-import.json`: the selected node exported with `exportAsync({ format: 'JSON_REST_V1' })`.
- `assets/manifest.json`: a manifest with exported asset metadata.
- `assets/*`: exported SVG assets for vector-like and image-fill nodes.

Manifest entries use this shape:

```json
{
  "version": 1,
  "assets": [
    {
      "kind": "node",
      "nodeId": "1:2",
      "path": "assets/1_2.svg",
      "mimeType": "image/svg+xml",
      "width": 24,
      "height": 24
    }
  ]
}
```

`pixel` import mode uses these assets to render complex nodes as `Image` nodes for higher visual fidelity. `editable` mode still favors editable schema components and uses assets only where the importer cannot represent the node structurally.
