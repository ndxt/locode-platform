import { monaco, setupMonacoWorkers } from '@shenbi/monaco-tools';

const REACT_PAGE_HOST_DEPS_DTS = `
declare namespace JSX {
  interface Element {}
  interface IntrinsicElements {
    [elementName: string]: any;
  }
}

declare module 'react' {
  export type ReactNode = any;
  export type ComponentType<P = any> = (props: P) => any;
  export type Dispatch<A> = (value: A) => void;
  export type SetStateAction<S> = S | ((previousState: S) => S);

  export function createElement(type: any, props?: any, ...children: any[]): any;
  export function useMemo<T>(factory: () => T, deps: any[] | undefined): T;
  export function useCallback<T extends (...args: any[]) => any>(
    callback: T,
    deps: any[] | undefined,
  ): T;
  export function useEffect(effect: () => void | (() => void), deps?: any[]): void;
  export function useLayoutEffect(effect: () => void | (() => void), deps?: any[]): void;
  export function useRef<T>(initialValue: T): { current: T };
  export function useState<S>(initialState: S | (() => S)): [S, Dispatch<SetStateAction<S>>];
  export function lazy(factory: any): any;
  export const Suspense: any;

  export const Fragment: any;

  const React: {
    createElement: typeof createElement;
    Fragment: typeof Fragment;
    useCallback: typeof useCallback;
    useEffect: typeof useEffect;
    useLayoutEffect: typeof useLayoutEffect;
    useMemo: typeof useMemo;
    useRef: typeof useRef;
    useState: typeof useState;
  };
  export default React;
}

declare module 'antd' {
  export const Alert: any;
  export const Badge: any;
  export const Button: any;
  export const Card: any;
  export const Col: any;
  export const DatePicker: any;
  export const Divider: any;
  export const Empty: any;
  export const Flex: any;
  export const Form: any;
  export const Input: any;
  export const InputNumber: any;
  export const Layout: any;
  export const Modal: any;
  export const Popconfirm: any;
  export const Progress: any;
  export const Radio: any;
  export const Row: any;
  export const Select: any;
  export const Space: any;
  export const Statistic: any;
  export const Steps: any;
  export const Switch: any;
  export const Table: any;
  export const Tabs: any;
  export const Tag: any;
  export const TimePicker: any;
  export const Tooltip: any;
  export const Typography: any;

  const antd: Record<string, any>;
  export default antd;
}

declare module 'lucide-react' {
  export const ChevronDown: any;
  export const ChevronRight: any;
  export const CircleCheck: any;
  export const CircleX: any;
  export const Download: any;
  export const Edit: any;
  export const Eye: any;
  export const FileText: any;
  export const Plus: any;
  export const RefreshCw: any;
  export const Save: any;
  export const Search: any;
  export const Trash2: any;
  export const Upload: any;

  const icons: Record<string, any>;
  export default icons;
}

declare module 'dayjs' {
  const dayjs: any;
  export default dayjs;
}

declare module 'echarts' {
  export const init: any;
  export const graphic: any;
  export const use: any;
  const echarts: Record<string, any>;
  export default echarts;
}

declare module 'three' {
  export const AmbientLight: any;
  export const AdditiveBlending: any;
  export const BackSide: any;
  export const Box2: any;
  export const BufferAttribute: any;
  export const BufferGeometry: any;
  export const CatmullRomCurve3: any;
  export const Clock: any;
  export const Color: any;
  export const CylinderGeometry: any;
  export const DoubleSide: any;
  export const ExtrudeGeometry: any;
  export const Fog: any;
  export const Group: any;
  export const Line: any;
  export const LineBasicMaterial: any;
  export const LineSegments: any;
  export const Mesh: any;
  export const MeshBasicMaterial: any;
  export const MeshPhongMaterial: any;
  export const PerspectiveCamera: any;
  export const PlaneGeometry: any;
  export const PointLight: any;
  export const Points: any;
  export const PointsMaterial: any;
  export const Scene: any;
  export const Shape: any;
  export const ShapeGeometry: any;
  export const SphereGeometry: any;
  export const Vector2: any;
  export const Vector3: any;
  export const WebGLRenderer: any;
  export class TextureLoader {
    load(url: string, onLoad?: (texture: any) => void): any;
  }
  const THREE: Record<string, any>;
}

declare module '@react-three/fiber' {
  export const Canvas: any;
  export function useFrame(callback: any): void;
  export function useThree(selector?: any): any;
}

declare module '@react-three/drei' {
  export const Center: any;
  export const ContactShadows: any;
  export const Html: any;
  export const Instance: any;
  export const Instances: any;
  export const MeshReflectorMaterial: any;
  export const OrbitControls: any;
  export const Trail: any;
}

declare module 'autofit.js' {
  const autofit: any;
  export default autofit;
}

declare module 'd3-geo' {
  export const geoMercator: any;
  export const geoPath: any;
}

declare module 'gsap' {
  export const gsap: any;
  export default gsap;
}

declare module 'keli-heatmap.js' {
  const Heatmap: any;
  export default Heatmap;
}

declare module 'styled-components' {
  const styled: any;
  export default styled;
}

declare module 'zustand' {
  export function create<T = any>(initializer: any): any;
}

declare type ReactPageRequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  query?: Record<string, unknown>;
  body?: unknown;
  headers?: Record<string, string>;
};

declare type ReactPageGatewayRequest = ReactPageRequestOptions & {
  filename?: string;
};

declare type ReactPageLocode = {
  pageId?: string;
  appId?: string;
  apiPrefix?: string;
  config?: Record<string, unknown> & {
    baiduMapAk?: string;
  };
  externals?: Record<string, unknown>;
  loadExternal?: (specifier: 'baidu-map-gl' | string) => Promise<unknown>;
  assetUrl?: (fileId: string, mode?: 'preview' | 'download') => string;
  request: <T = unknown>(path: string, options?: ReactPageRequestOptions) => Promise<T>;
  gateway: <T = unknown>(apiId: string, request?: ReactPageGatewayRequest) => Promise<T>;
  downloadGateway?: (
    apiId: string,
    request?: ReactPageGatewayRequest,
  ) => Promise<{ url: string; status?: number; filename?: string }>;
};
`;

let reactPageMonacoReady = false;

export function setupReactPageMonaco(): void {
  if (reactPageMonacoReady) {
    return;
  }

  setupMonacoWorkers();

  const defaults = monaco.languages.typescript.typescriptDefaults;
  defaults.setCompilerOptions({
    ...defaults.getCompilerOptions(),
    allowNonTsExtensions: true,
    allowSyntheticDefaultImports: true,
    esModuleInterop: true,
    jsx: monaco.languages.typescript.JsxEmit.React,
    module: monaco.languages.typescript.ModuleKind.ESNext,
    moduleResolution: monaco.languages.typescript.ModuleResolutionKind.NodeJs,
    noEmit: true,
    skipLibCheck: true,
    target: monaco.languages.typescript.ScriptTarget.ES2020,
  });
  defaults.addExtraLib(REACT_PAGE_HOST_DEPS_DTS, 'file:///locode/react-page-host-deps.d.ts');

  reactPageMonacoReady = true;
}
