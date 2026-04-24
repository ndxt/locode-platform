import { Alert, Button, Collapse, Input, Tabs, Tag } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { ruleApi } from '@/api';
import { expressionFunctionGroups, expressionSpeedyGroups } from './expression_data';
import type { ExpressionProps } from './types';

export default function Expression({
  value = '',
  readonly = false,
  params = [],
  onChange,
}: ExpressionProps) {
  const textAreaRef = useRef<any>(null);
  const [active, setActive] = useState('1');
  const [collapse, setCollapse] = useState<string | string[]>([]);
  const [tips, setTips] = useState(expressionFunctionGroups[0]?.children[0]);
  const [variables, setVariables] = useState(params);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<string>();

  useEffect(() => {
    setVariables(params.map((item) => ({ ...item, value: item.value ?? '' })));
  }, [params]);

  const getTextArea = () =>
    textAreaRef.current?.resizableTextArea?.textArea as HTMLTextAreaElement | undefined;

  const select = (text: string, isFunc = false): void => {
    if (readonly) return;

    const nextText = isFunc ? `${text}()` : text;
    const textArea = getTextArea();
    const start = textArea?.selectionStart ?? value.length;
    const end = textArea?.selectionEnd ?? value.length;
    const nextValue = `${value.substring(0, start)}${nextText}${value.substring(end)}`;
    onChange?.(nextValue);

    window.requestAnimationFrame(() => {
      const nextTextArea = getTextArea();
      nextTextArea?.focus();
      if (nextTextArea) {
        nextTextArea.selectionStart = start + nextText.length;
        nextTextArea.selectionEnd = start + nextText.length;
      }
    });
  };

  const test = async (): Promise<void> => {
    setLoading(true);
    try {
      const response = await ruleApi.test({
        formula: value,
        params: variables.reduce<Record<string, string>>((data, item) => {
          data[item.key] = item.value ?? '';
          return data;
        }, {}),
      });
      const payload = response?.data as { code?: number; data?: unknown } | undefined;
      if (payload?.code === 0) {
        setResult(`计算结果：${payload.data ?? '暂无结果'}`);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="expression">
      <Input.TextArea
        ref={textAreaRef}
        value={value}
        readOnly={readonly}
        allowClear={!readonly}
        rows={4}
        onChange={(event) => onChange?.(event.target.value)}
      />
      <div className="expression__speedy">
        {expressionSpeedyGroups.map((group, index) => (
          <div key={index}>
            {group.map((item) => (
              <Tag key={item} onClick={() => select(item)}>
                {item}
              </Tag>
            ))}
          </div>
        ))}
      </div>
      <div className="expression__method">
        <Tabs
          activeKey={active}
          items={[
            { key: '1', label: '函数' },
            { key: '2', label: '变量' },
          ]}
          onChange={setActive}
        />
        {active === '1' ? (
          <div className="expression__func">
            <Collapse
              ghost
              accordion
              activeKey={collapse}
              items={expressionFunctionGroups.map((group) => ({
                key: group.key,
                label: group.title,
                children: group.children.map((item) => (
                  <div
                    key={item.key}
                    className="expression__data"
                    onMouseEnter={() => setTips(item)}
                    onMouseLeave={() => setTips(undefined)}
                    onClick={() => select(item.label, true)}
                  >
                    {item.title}
                  </div>
                )),
              }))}
              onChange={setCollapse}
            />
            <div className="expression__view">
              <b>{tips?.label}</b>
              <p>{tips?.info}</p>
            </div>
          </div>
        ) : (
          <ul className="expression__params">
            {variables.map((item, index) => (
              <li key={`${item.key}-${index}`}>
                <span onClick={() => select(item.key)}>
                  {item.name}（{item.key}）
                </span>
                <Input
                  size="small"
                  value={item.value}
                  placeholder="请输入"
                  onChange={(event) => {
                    const nextVariables = [...variables];
                    nextVariables[index] = { ...item, value: event.target.value };
                    setVariables(nextVariables);
                  }}
                />
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="expression__calc">
        <Button className="blue" loading={loading} onClick={() => void test()}>
          计算
        </Button>
        {result !== undefined ? <Alert message={result} type="info" /> : null}
      </div>
    </div>
  );
}
