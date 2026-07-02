import * as React from 'react';
import * as Fiber from '@react-three/fiber';
import * as Drei from '@react-three/drei';
import autofit from 'autofit.js';
import * as d3Geo from 'd3-geo';
import * as echarts from 'echarts';
import * as gsapModule from 'gsap';
// @ts-expect-error keli-heatmap.js does not publish TypeScript declarations.
import Heatmap from 'keli-heatmap.js';
import styled, * as styledComponents from 'styled-components';
import * as THREE from 'three';
import * as zustand from 'zustand';

import type { ReactPageExternalModuleMap } from './react-page-compiler';

function createModule(namespace: Record<string, unknown>, defaultValue?: unknown) {
  return {
    __esModule: true,
    ...namespace,
    ...(defaultValue === undefined ? {} : { default: defaultValue }),
  };
}

export const REACT_PAGE_HOST_MODULES: ReactPageExternalModuleMap = {
  react: createModule(React, React),
  '@react-three/fiber': createModule(Fiber),
  '@react-three/drei': createModule(Drei),
  'autofit.js': createModule({}, autofit),
  'd3-geo': createModule(d3Geo),
  echarts: createModule(echarts, echarts),
  gsap: createModule(gsapModule, gsapModule.gsap ?? gsapModule),
  'keli-heatmap.js': createModule({}, Heatmap),
  'styled-components': createModule(styledComponents, styled),
  three: createModule(THREE, THREE),
  zustand: createModule(zustand),
};
