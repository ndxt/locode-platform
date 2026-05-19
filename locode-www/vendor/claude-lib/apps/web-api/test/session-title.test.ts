import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildSessionTitleMessages,
  sanitizeGeneratedSessionTitle,
} from '../src/sessionTitle.ts'

test('sanitizes generated session titles', () => {
  assert.equal(sanitizeGeneratedSessionTitle('标题：考勤管理系统搭建。'), '考勤管理系统搭建')
  assert.equal(sanitizeGeneratedSessionTitle('"员工档案维护"'), '员工档案维护')
  assert.equal(sanitizeGeneratedSessionTitle('session_abc123'), '')
  assert.equal(
    sanitizeGeneratedSessionTitle('<locode-context>applicationId: app</locode-context> 考勤页面生成'),
    '考勤页面生成',
  )
})

test('builds title generation prompt without tool instructions', () => {
  const messages = buildSessionTitleMessages('创建考勤申请和审批页面')

  assert.equal(messages.length, 1)
  assert.equal(messages[0]?.role, 'user')
  assert.match(messages[0]?.content ?? '', /只返回标题文本/)
  assert.match(messages[0]?.content ?? '', /创建考勤申请和审批页面/)
})
