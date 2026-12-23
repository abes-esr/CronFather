import {describe, expect, test} from 'bun:test'
import {formatActiveDuration, parseSupervision} from './supervision'

const example = `2026-12-23T10:06:55.659Z;START;26665169
2026-12-23T10:07:55.659Z;HRTBT
2026-12-23T10:08:55.659Z;HRTBT
2026-12-23T10:09:55.659Z;HRTBT
2026-12-23T10:08:55.659Z;STOP;OK
2026-12-23T10:08:55.659Z;END;0
`

describe('parseSupervision', () => {
  test('parses a completed supervision file', () => {
    const parsed = parseSupervision(example)
    expect(parsed.startAt).toBe('2026-12-23T10:06:55.659Z')
    expect(parsed.pid).toBe('26665169')
    expect(parsed.heartbeats).toHaveLength(3)
    expect(parsed.stopAt).toBe('2026-12-23T10:08:55.659Z')
    expect(parsed.stopMessage).toBe('OK')
    expect(parsed.endAt).toBe('2026-12-23T10:08:55.659Z')
    expect(parsed.endCode).toBe('0')
    expect(parsed.activeDurationMs).toBe(3 * 60 * 1000)
    expect(parsed.errors).toEqual([])
  })

  test('flags a missing file', () => {
    expect(parseSupervision(null).errors).toEqual(['Fichier de supervision manquant'])
    expect(parseSupervision('   ').errors).toEqual(['Fichier de supervision manquant'])
  })

  test('flags an unfinished run', () => {
    const parsed = parseSupervision(
      '2026-12-23T10:06:55.659Z;START;1\n2026-12-23T10:07:55.659Z;HRTBT\n',
    )
    expect(parsed.endAt).toBeNull()
    expect(parsed.errors).toEqual(['Exécution non terminée'])
    expect(parsed.activeDurationMs).toBe(60 * 1000)
  })

  test('flags end without stop and a non-zero code', () => {
    const parsed = parseSupervision(
      '2026-12-23T10:06:55.659Z;START;1\n2026-12-23T10:07:55.659Z;HRTBT\n2026-12-23T10:08:55.659Z;END;1\n',
    )
    expect(parsed.stopAt).toBeNull()
    expect(parsed.endCode).toBe('1')
    expect(parsed.errors).toEqual(['Fin programme absente', 'Code de retour 1'])
  })

  test('accepts HEARTBEAT as well as HRTBT', () => {
    const parsed = parseSupervision(
      '2026-12-23T10:00:00.000Z;START;1\n2026-12-23T10:00:10.000Z;HEARTBEAT\n2026-12-23T10:00:10.000Z;STOP;OK\n2026-12-23T10:00:10.000Z;END;0\n',
    )
    expect(parsed.heartbeats).toEqual(['2026-12-23T10:00:10.000Z'])
    expect(parsed.activeDurationMs).toBe(10 * 1000)
    expect(parsed.errors).toEqual([])
  })
})

describe('formatActiveDuration', () => {
  test('formats durations in french units', () => {
    expect(formatActiveDuration(null)).toBe('—')
    expect(formatActiveDuration(400)).toBe("moins d'une seconde")
    expect(formatActiveDuration(8000)).toBe('8 s')
    expect(formatActiveDuration(125000)).toBe('2 min 5 s')
    expect(formatActiveDuration(3723000)).toBe('1 h 2 min 3 s')
  })
})
