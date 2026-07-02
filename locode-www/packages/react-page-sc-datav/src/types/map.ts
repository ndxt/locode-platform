export type GeoJSONGeometryType =
  | 'Point'
  | 'MultiPoint'
  | 'LineString'
  | 'MultiLineString'
  | 'Polygon'
  | 'MultiPolygon'
  | 'GeometryCollection';

export interface GeoJSONGeometry {
  type: GeoJSONGeometryType;
  coordinates: number[] | number[][] | number[][][] | number[][][][] | number[][][][][];
}

export interface GeoJSONFeature<P = Record<string, unknown>, G = GeoJSONGeometry> {
  type: 'Feature';
  geometry: G;
  properties: P;
}

export interface GeoJSONFeatureCollection<P = Record<string, unknown>, G = GeoJSONGeometry> {
  type: 'FeatureCollection';
  features: GeoJSONFeature<P, G>[];
}

export interface CityProperties {
  adcode: number;
  name: string;
  center: [number, number];
  centroid: [number, number];
  childrenNum: number;
  level: string;
  parent: { adcode: number };
  subFeatureIndex: number;
  acroutes: number[];
}

export type CityGeoJSON = GeoJSONFeatureCollection<
  CityProperties,
  { type: 'MultiPolygon'; coordinates: number[][][][] }
>;
