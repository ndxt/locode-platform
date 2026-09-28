# React Page External Assets

Dependencies are opt-in and platform-controlled. Prefer built-in React/AntD. Static external imports
must use a current platform whitelist entry (`dayjs`, `echarts`, `three`, `d3-geo`, `gsap`); do not
hard-code a CDN URL. The script/global Baidu Map GL SDK uses `locode.loadExternal("baidu-map-gl")`.
Read its AK through `locode.config?.baiduMapAk` or the loader and provide a no-AK fallback UI.

Upload images, GeoJSON, textures and other static/binary assets to the Locode file service first.
Keep the returned real file ids in an `ASSETS` constant and use `locode.assetUrl(fileId)` for loading;
do not invent asset ids or copy business-project resource identifiers from examples.

For sc-datav-style reproduction, keep the implementation visible in the page project. Split large
implementations into modules such as `./demo.tsx`, `./assets.ts`, `./map/base.tsx` and
`./map/flyLine.tsx` using `project-modules.md`. Do not use hidden draft blobs or import
`@shenbi/react-page-sc-datav` or another platform-local demo module.
