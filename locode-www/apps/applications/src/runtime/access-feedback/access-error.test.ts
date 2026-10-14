import { describe, expect, it } from 'vitest';
import { classifyRuntimeAccessError, classifyRuntimeAccessResponse } from './access-error';

describe('classifyRuntimeAccessError', () => {
  it.each([
    [{ httpStatus: 401 }, 'login'],
    [{ businessCode: 302, status: 400, httpStatus: 200 }, 'login'],
    [{ httpStatus: 403 }, 'forbidden'],
    [{ businessCode: '403', httpStatus: 200 }, 'forbidden'],
    [{ payload: { code: '403', message: '权限拒绝' } }, 'forbidden'],
    [{ payload: { error: 'no auth: permission declined' } }, 'forbidden'],
    [{ payload: { error: { message: 'need role: SYSADMIN' } } }, 'forbidden'],
    [Object.assign(new Error('拒绝'), { status: 403 }), 'forbidden'],
    [new Error('no auth: 模块(API); need role: SYSADMIN.'), 'forbidden'],
    [new Error('need role: SYSADMIN'), 'forbidden'],
    [new Error('当前账号没有访问权限，请联系管理员'), 'forbidden'],
    [new Error('登录已失效，请重新登录'), 'login'],
    [new Error('Request failed with status 403'), 'forbidden'],
    [{ runtimeAccessHandled: true, kind: 'login' }, 'login'],
    [{ runtimeAccessHandled: true, kind: 'forbidden' }, 'forbidden'],
    [{ status: 500, message: '数据库连接失败' }, undefined],
    [{ businessCode: 800, message: '记录不存在' }, undefined],
    [{ status: 400, message: '角色配置参数无效' }, undefined],
    [new Error('权限服务暂时不可用'), undefined],
    [new Error('认证服务器连接失败'), undefined],
    [new TypeError('Failed to fetch'), undefined],
    [{ message: 'forbiddenOption字段缺失' }, undefined],
    [undefined, undefined],
  ])('classifies %j as %s', (error, expected) => {
    expect(classifyRuntimeAccessError(error)).toBe(expected);
  });
});

describe('classifyRuntimeAccessResponse', () => {
  it('detects a wrapped HTTP 200 business denial without consuming the original body', async () => {
    const payload = { code: 403, message: 'no auth: details; need role: administrator.' };
    const response = new Response(JSON.stringify(payload), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
    expect(await classifyRuntimeAccessResponse(response)).toBe('forbidden');
    expect(response.bodyUsed).toBe(false);
    expect(await response.json()).toEqual(payload);
  });

  it('recognizes HTTP rejection without parsing a binary response', async () => {
    expect(await classifyRuntimeAccessResponse(new Response('binary', { status: 403 }))).toBe(
      'forbidden',
    );
  });

  it('keeps successful domain data and ordinary business errors available to the caller', async () => {
    const payloads = [
      { code: 0, message: '成功', data: { message: '无权限历史事件', code: 403 } },
      { code: 800, message: '参数无效' },
      { message: '无权限历史事件' },
    ];
    for (const payload of payloads) {
      const response = new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
      expect(await classifyRuntimeAccessResponse(response)).toBeUndefined();
      expect(await response.json()).toEqual(payload);
    }
  });

  it('does not turn malformed JSON or ordinary 500 into a permission rejection', async () => {
    const response = new Response('{ invalid json', {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
    expect(await classifyRuntimeAccessResponse(response)).toBeUndefined();
    expect(await response.text()).toBe('{ invalid json');
  });
});
