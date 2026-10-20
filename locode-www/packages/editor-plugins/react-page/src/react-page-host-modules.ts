import * as ApplicationPages from '@shenbi/locode-runtime-components';
import * as React from 'react';
import * as Fiber from '@react-three/fiber';
import * as Drei from '@react-three/drei';
import autofit from 'autofit.js';
import dayjs from 'dayjs';
import * as d3Geo from 'd3-geo';
import * as echarts from 'echarts';
import * as echartsCharts from 'echarts/charts';
import * as echartsComponents from 'echarts/components';
import * as echartsCore from 'echarts/core';
import * as echartsFeatures from 'echarts/features';
import * as echartsRenderers from 'echarts/renderers';
import * as gsapModule from 'gsap';
// @ts-expect-error keli-heatmap.js does not publish TypeScript declarations.
import Heatmap from 'keli-heatmap.js';
import styled, * as styledComponents from 'styled-components';
import * as THREE from 'three';
import * as zustand from 'zustand';
import * as zustandMiddleware from 'zustand/middleware';

import type { ReactPageExternalModuleMap } from './react-page-compiler';

function createModule(namespace: Record<string, unknown>, defaultValue?: unknown) {
  return {
    __esModule: true,
    ...namespace,
    ...(defaultValue === undefined ? {} : { default: defaultValue }),
  };
}

export const REACT_PAGE_HOST_MODULES: ReactPageExternalModuleMap = {
  '@shenbi/locode-runtime-components': createModule(ApplicationPages),
  react: createModule(React, React),
  '@react-three/fiber': createModule(Fiber),
  '@react-three/drei': createModule(Drei),
  'autofit.js': createModule({}, autofit),
  dayjs: createModule({}, dayjs),
  'd3-geo': createModule(d3Geo),
  echarts: createModule(echarts, echarts),
  'echarts/core': createModule(echartsCore, echartsCore),
  'echarts/charts': createModule(echartsCharts, echartsCharts),
  'echarts/components': createModule(echartsComponents, echartsComponents),
  'echarts/features': createModule(echartsFeatures, echartsFeatures),
  'echarts/renderers': createModule(echartsRenderers, echartsRenderers),
  gsap: createModule(gsapModule, gsapModule.gsap ?? gsapModule),
  'keli-heatmap.js': createModule({}, Heatmap),
  'styled-components': createModule(styledComponents, styled),
  three: createModule(THREE, THREE),
  zustand: createModule(zustand),
  'zustand/middleware': createModule(zustandMiddleware),
};
