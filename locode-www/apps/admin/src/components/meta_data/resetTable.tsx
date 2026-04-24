import { LoadingOutlined, TranslationOutlined } from '@ant-design/icons';
import { Input, Tabs } from 'antd';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { type FormRef, Form } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { translate } from '@/utils';
import { resetTableItems } from './form_items';
import SetFieldCode from './operation/SetFieldCode';
import SetFieldIndex from './operation/SetFieldIndex';
import SetFieldList from './operation/SetFieldList';
import './style.less';
import type { MetaDataPanelProps, MetaDataPanelRef } from './types';
import { ensureMetadataJson } from './utils';

const ResetTable = forwardRef<MetaDataPanelRef, MetaDataPanelProps>(function ResetTable(
  { loading = false, formData = {} },
  ref,
) {
  const formRef = useRef<FormRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');
  const [active, setActive] = useState('1');
  const [translateLoading, setTranslateLoading] = useState(false);
  const [, forceUpdate] = useState(0);

  const updateData = (data: Record<string, unknown>): void => {
    Object.assign(formData, data);
    forceUpdate((value) => value + 1);
  };

  const translateEn = async (): Promise<void> => {
    if (!formData.tableLabelName) return;
    setTranslateLoading(true);
    const en = await translate(String(formData.tableLabelName), topUnit);
    if (en) {
      updateData({ tableName: en });
      await formRef.current?.form.validateFields(['tableName']);
    }
    setTranslateLoading(false);
  };

  useEffect(() => {
    ensureMetadataJson(formData);
    forceUpdate((value) => value + 1);
  }, [formData]);

  useImperativeHandle(ref, () => ({ Form: () => formRef.current?.form }), []);

  return (
    <div className="metadata_panel panel_div">
      <div className="left">
        <Form
          ref={formRef}
          items={resetTableItems({ formData })}
          data={formData}
          disabled={loading}
          labelCol={{ span: 4 }}
          onChange={updateData}
        >
          <Input
            key="tableName"
            value={String(formData.tableName ?? '')}
            onChange={(event) => updateData({ tableName: event.target.value })}
            suffix={
              translateLoading ? (
                <LoadingOutlined className="blue" style={{ fontSize: 20 }} />
              ) : (
                <TranslationOutlined
                  className={`blue ${formData.tableLabelName ? '' : 'ban'}`}
                  style={{ fontSize: 20 }}
                  onClick={() => void translateEn()}
                />
              )
            }
          />
        </Form>
      </div>
      <div className="right">
        <Tabs
          activeKey={active}
          onChange={setActive}
          items={[
            { key: '1', label: '字段明细' },
            { key: '2', label: '索引' },
            { key: '3', label: 'DDL', disabled: !formData.tableId },
          ]}
        />
        {active === '1' ? <SetFieldList formData={formData} /> : null}
        {active === '2' ? <SetFieldIndex formData={formData} /> : null}
        {active === '3' ? <SetFieldCode formData={formData} language="sql" /> : null}
      </div>
    </div>
  );
});

export default ResetTable;
