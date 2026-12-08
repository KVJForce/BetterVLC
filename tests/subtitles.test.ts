import { describe, expect, it } from 'vitest'
import { cueAt, parseVtt, type Cue } from '../src/renderer/src/lib/subtitles'

describe('parseVtt', () => {
  it('strips the BOM and skips the WEBVTT header line', () => {
    const cues = parseVtt('\uFEFFWEBVTT\n\n00:00:01.000 --> 00:00:02.000\nHello\n')
    expect(cues).toEqual([{ start: 1, end: 2, text: 'Hello', line: undefined, align: undefined }])
  })

  it('handles CRLF line endings', () => {
    const cues = parseVtt('WEBVTT\r\n\r\n00:00:01.000 --> 00:00:03.000\r\nFirst line\r\nSecond line\r\n')
    expect(cues).toHaveLength(1)
    expect(cues[0]?.text).toBe('First line\nSecond line')
  })

  it('skips NOTE, STYLE and REGION blocks', () => {
    const input = [
      'WEBVTT',
      '',
      'NOTE this is a comment',
      '',
      'STYLE',
      '::cue { color: white; }',
      '',
      'REGION',
      'id:top',
      '',
      '00:00:02.000 --> 00:00:04.000',
      'Body',
      ''
    ].join('\n')
    const cues = parseVtt(input)
    expect(cues).toHaveLength(1)
    expect(cues[0]?.text).toBe('Body')
  })

  it('parses a cue with an identifier line before the timing line', () => {
    const cues = parseVtt('WEBVTT\n\ncue-42\n00:00:05.000 --> 00:00:06.000\nIdentified\n')
    expect(cues).toHaveLength(1)
    expect(cues[0]).toMatchObject({ start: 5, end: 6, text: 'Identified' })
  })

  it('joins multi-line cue bodies with newlines', () => {
    const cues = parseVtt('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nline one\nline two\nline three\n')
    expect(cues[0]?.text).toBe('line one\nline two\nline three')
  })

  it('strips HTML tags and converts <br> to newlines', () => {
    const cues = parseVtt('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n<i>Hello</i> <b>world</b><br>next\n')
    expect(cues[0]?.text).toBe('Hello world\nnext')
  })

  it('strips ASS override blocks', () => {
    const cues = parseVtt('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n{\\i1}italic{\\i0} plain\n')
    expect(cues[0]?.text).toBe('italic plain')
  })

  it('decodes HTML entities', () => {
    const cues = parseVtt(
      'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n&amp; &lt; &gt; &quot; &#39; &nbsp;done\n'
    )
    // Note: &nbsp; decodes to a plain space, so "&#39; &nbsp;done" yields two spaces.
    expect(cues[0]?.text).toBe('& < > " \'  done')
  })

  it('parses line: and align: settings', () => {
    const cues = parseVtt(
      'WEBVTT\n\n00:00:01.000 --> 00:00:02.000 line:10% align:center\nTop text\n\n' +
        '00:00:03.000 --> 00:00:04.000 line:-2 align:end\nBottom text\n'
    )
    expect(cues[0]).toMatchObject({ line: 10, align: 'center' })
    expect(cues[1]).toMatchObject({ line: -2, align: 'end' })
  })

  it('skips invalid cues (end <= start, non-finite, empty body)', () => {
    const input = [
      'WEBVTT',
      '',
      '00:00:05.000 --> 00:00:05.000', // end == start
      'Equal times',
      '',
      '00:00:09.000 --> 00:00:04.000', // end < start
      'Reversed',
      '',
      '1:2:.. --> 2:3:..', // non-finite timestamps
      'NaN cue',
      '',
      '00:00:07.000 --> 00:00:08.000',
      '<br>', // empty after cleaning
      '',
      '00:00:01.000 --> 00:00:02.000',
      'Only valid one',
      ''
    ].join('\n')
    const cues = parseVtt(input)
    expect(cues).toHaveLength(1)
    expect(cues[0]?.text).toBe('Only valid one')
  })

  it('sorts output by start time', () => {
    const input = [
      'WEBVTT',
      '',
      '00:00:10.000 --> 00:00:12.000',
      'Third',
      '',
      '00:00:01.000 --> 00:00:03.000',
      'First',
      '',
      '00:00:05.000 --> 00:00:07.000',
      'Second',
      ''
    ].join('\n')
    expect(parseVtt(input).map((c) => c.text)).toEqual(['First', 'Second', 'Third'])
  })

  it('accepts comma-as-decimal timestamps', () => {
    const cues = parseVtt('WEBVTT\n\n00:00:01,000 --> 00:00:02,500\nComma\n')
    expect(cues[0]).toMatchObject({ start: 1, end: 2.5 })
  })

  it('accepts MM:SS.mmm two-part timestamps', () => {
    const cues = parseVtt('WEBVTT\n\n01:30.500 --> 01:35.000\nTwo part\n')
    expect(cues[0]).toMatchObject({ start: 90.5, end: 95 })
  })
})

describe('cueAt', () => {
  const cues: Cue[] = [
    { start: 1, end: 3, text: 'a' },
    { start: 6, end: 8, text: 'b' },
    { start: 11, end: 13, text: 'c' }
  ]

  it('returns null before the first cue', () => {
    expect(cueAt(cues, 0, 0)).toBeNull()
  })

  it('returns the cue when inside it', () => {
    expect(cueAt(cues, 2, 0)).toBe(cues[0])
    expect(cueAt(cues, 7, 0)).toBe(cues[1])
  })

  it('returns null in a gap between cues', () => {
    expect(cueAt(cues, 4, 0)).toBeNull()
    expect(cueAt(cues, 10, 0)).toBeNull()
  })

  it('returns null after the last cue', () => {
    expect(cueAt(cues, 50, 0)).toBeNull()
  })

  it('treats start and end boundaries inclusively', () => {
    expect(cueAt(cues, 1, 0)).toBe(cues[0])
    expect(cueAt(cues, 3, 0)).toBe(cues[0])
    expect(cueAt(cues, 13, 0)).toBe(cues[2])
  })

  it('shifts the effective time by the delay (positive delay shows cues later)', () => {
    const single: Cue[] = [{ start: 10, end: 12, text: 'x' }]
    // Without delay the cue is active at t=11.
    expect(cueAt(single, 11, 0)).toBe(single[0])
    // With delay 5, effective time is 6 -> still before the cue.
    expect(cueAt(single, 11, 5)).toBeNull()
    // Effective time reaches 10 only at wall time 15.
    expect(cueAt(single, 15, 5)).toBe(single[0])
  })
})

describe('cueAt long-cue regression (H21)', () => {
  // One long cue followed by twelve short ones; the old four-cue backward
  // walk missed the long cue once newer cues had started.
  const longCue: Cue = { start: 10, end: 60, text: 'long' }
  const later: Cue[] = Array.from({ length: 12 }, (_, i) => ({
    start: 12 + i * 2,
    end: 12 + i * 2 + 1,
    text: `s${i}`
  }))
  const cues: Cue[] = [longCue, ...later]

  it('finds the long cue at a time covered only by it', () => {
    // t=50: binary search lands on the last cue (start 34), which is long
    // over; the backward walk must still reach the long cue at index 0.
    expect(cueAt(cues, 50, 0)).toBe(longCue)
    expect(cueAt(cues, 40, 0)).toBe(longCue)
    expect(cueAt(cues, 60, 0)).toBe(longCue)
  })

  it('prefers the latest-starting active cue when several overlap', () => {
    // t=20 is covered by the long cue AND by cue s4 (20-21); the binary
    // search candidate wins, which is the documented behaviour.
    expect(cueAt(cues, 20, 0)).toBe(later[4])
  })

  it('works across repeated calls on the same array (prefix-max cache)', () => {
    const first = cueAt(cues, 50, 0)
    const second = cueAt(cues, 50, 0)
    expect(first).toBe(longCue)
    expect(second).toBe(first)
    // Different query times on the same cached array.
    expect(cueAt(cues, 20, 0)).toBe(later[4])
    expect(cueAt(cues, 50, 0)).toBe(longCue)
  })
})
