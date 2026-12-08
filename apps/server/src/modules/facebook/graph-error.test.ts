import { describe, expect, it } from 'vitest'
import { classifyGraphError, GraphError } from './graph-error'

describe('classifyGraphError', () => {
  it('190 => token', () => {
    const e = classifyGraphError({
      status: 400,
      body: { error: { code: 190, message: 'bad' } },
    })
    expect(e).toBeInstanceOf(GraphError)
    expect(e.kind).toBe('token')
    expect(e.code).toBe(190)
    expect(e.status).toBe(400)
    expect(e.fbMessage).toBe('bad')
  })
  it('102 => token', () => {
    expect(
      classifyGraphError({ status: 400, body: { error: { code: 102 } } }).kind,
    ).toBe('token')
  })
  it('200 => permission', () => {
    expect(
      classifyGraphError({ status: 400, body: { error: { code: 200 } } }).kind,
    ).toBe('permission')
  })
  it('10 và 299 => permission', () => {
    expect(
      classifyGraphError({ status: 400, body: { error: { code: 10 } } }).kind,
    ).toBe('permission')
    expect(
      classifyGraphError({ status: 400, body: { error: { code: 299 } } }).kind,
    ).toBe('permission')
  })
  it('502 không body => server', () => {
    expect(classifyGraphError({ status: 502 }).kind).toBe('server')
  })
  it('502 body không JSON => server', () => {
    expect(classifyGraphError({ status: 502, body: '<html>' }).kind).toBe(
      'server',
    )
  })
  it('networkError => network', () => {
    expect(classifyGraphError({ networkError: new TypeError() }).kind).toBe(
      'network',
    )
  })
  it('613, 4, 17, 32, 341 => rate_limit', () => {
    for (const code of [4, 17, 32, 341, 613]) {
      expect(
        classifyGraphError({ status: 400, body: { error: { code } } }).kind,
      ).toBe('rate_limit')
    }
  })
  it('HTTP 429 không code => rate_limit', () => {
    expect(classifyGraphError({ status: 429 }).kind).toBe('rate_limit')
  })
  it('HTTP 500 với code lạ => server, code token vẫn là token', () => {
    expect(
      classifyGraphError({ status: 500, body: { error: { code: 1 } } }).kind,
    ).toBe('server')
    expect(
      classifyGraphError({ status: 500, body: { error: { code: 190 } } }).kind,
    ).toBe('token')
  })
  it('1, 2 => transient (status 4xx)', () => {
    expect(
      classifyGraphError({ status: 400, body: { error: { code: 1 } } }).kind,
    ).toBe('transient')
    expect(
      classifyGraphError({ status: 400, body: { error: { code: 2 } } }).kind,
    ).toBe('transient')
  })
  it('còn lại => other, lấy subcode', () => {
    const e = classifyGraphError({
      status: 400,
      body: { error: { code: 100, error_subcode: 33 } },
    })
    expect(e.kind).toBe('other')
    expect(e.subcode).toBe(33)
  })
  it('body rỗng 400 => other', () => {
    expect(classifyGraphError({ status: 400 }).kind).toBe('other')
  })
})
