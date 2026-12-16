import { describe, expect, it } from 'vitest';
import { createDefaultScene } from '../constants/templates';
import { exportToSrt, exportToVtt, getActiveWordIndex } from '../lib/subtitles';

describe('subtitles exporter', () => {
  const scenes = [
    createDefaultScene({
      id: 'a',
      headline: 'Hola mundo',
      caption: 'Subtítulo uno',
      cta: '',
      durationMs: 3200,
    }),
    createDefaultScene({
      id: 'b',
      headline: 'Siguiente paso',
      caption: 'Actúa ahora',
      cta: 'SÍGUEME',
      durationMs: 2800,
    }),
  ];

  it('exports valid SRT format with sequential cues and comma decimals', () => {
    const srt = exportToSrt(scenes);
    expect(srt).toContain('1\n00:00:00,000 --> 00:00:03,200\nHola mundo\nSubtítulo uno');
    expect(srt).toContain('2\n00:00:03,200 --> 00:00:06,000\nSiguiente paso\nActúa ahora\nSÍGUEME');
  });

  it('exports valid WEBVTT format with dot decimals', () => {
    const vtt = exportToVtt(scenes);
    expect(vtt.startsWith('WEBVTT')).toBe(true);
    expect(vtt).toContain('00:00:00.000 --> 00:00:03.200');
    expect(vtt).toContain('00:00:03.200 --> 00:00:06.000');
  });

  it('computes active karaoke word index within bounds', () => {
    expect(getActiveWordIndex('', 0.5)).toBe(-1);
    expect(getActiveWordIndex('uno dos tres cuatro', 0)).toBe(0);
    expect(getActiveWordIndex('uno dos tres cuatro', 0.5)).toBe(2);
    expect(getActiveWordIndex('uno dos tres cuatro', 1)).toBe(3);
  });
});
