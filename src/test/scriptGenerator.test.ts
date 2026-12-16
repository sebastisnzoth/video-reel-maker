import { describe, expect, it } from 'vitest';
import { generateScenesFromIdea, splitRawScriptToScenes } from '../lib/scriptGenerator';

describe('scriptGenerator', () => {
  it('generates structured hook-to-CTA scenes matching requested count', () => {
    const scenes = generateScenesFromIdea({
      topic: 'ventas B2B',
      audience: 'fundadores',
      cta: 'AGENDA AHORA',
      tone: 'energico',
      sceneCount: 4,
      captionPreset: 'karaoke',
    });

    expect(scenes).toHaveLength(4);
    expect(scenes[0].badge).toBe('GANCHO');
    expect(scenes[0].headline.toLowerCase()).toContain('ventas b2b');
    expect(scenes[3].cta).toBe('AGENDA AHORA');
    expect(scenes.every((s) => s.style.captionPreset === 'karaoke')).toBe(true);
  });

  it('clamps requested scene count between 3 and 6', () => {
    expect(
      generateScenesFromIdea({
        topic: 'x',
        audience: 'y',
        cta: 'z',
        tone: 'directo',
        sceneCount: 1,
        captionPreset: 'pill',
      }),
    ).toHaveLength(3);
    expect(
      generateScenesFromIdea({
        topic: 'x',
        audience: 'y',
        cta: 'z',
        tone: 'inspirador',
        sceneCount: 20,
        captionPreset: 'editorial',
      }),
    ).toHaveLength(6);
  });

  it('splits pasted script lines into timed scenes', () => {
    const scenes = splitRawScriptToScenes(
      'Primera frase corta.\n\nEsta segunda frase tiene muchas palabras para generar titular y subtítulo automático.',
      'neon',
    );
    expect(scenes).toHaveLength(2);
    expect(scenes[0].style.captionPreset).toBe('neon');
    expect(scenes[1].caption.length).toBeGreaterThan(0);
    expect(scenes[1].durationMs).toBeGreaterThanOrEqual(2400);
    expect(splitRawScriptToScenes('   \n\n  ')).toEqual([]);
  });
});
