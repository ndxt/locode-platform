import { Empty as AntEmpty } from 'antd';
import type { SmartEmptyProps } from './types';

export default function Empty(props: SmartEmptyProps) {
  return <AntEmpty {...props} image={AntEmpty.PRESENTED_IMAGE_SIMPLE} />;
}
