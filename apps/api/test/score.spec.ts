import { describe, expect, it } from 'vitest';
import { classify, computeScore, DEFAULT_WEIGHTS, validateWeights, validPhone } from '../src/domain/score';

describe('classificação do Lead Score — limites (CT052)', () => {
  const cases: [number, string][] = [
    [0, 'POOR'], [39, 'POOR'], [40, 'LOW'], [59, 'LOW'], [60, 'MEDIUM'],
    [74, 'MEDIUM'], [75, 'HIGH'], [89, 'HIGH'], [90, 'MAX_PRIORITY'], [100, 'MAX_PRIORITY'],
  ];
  it.each(cases)('score %i → %s', (s, band) => expect(classify(s)).toBe(band));
});

describe('validação de pesos (CT054)', () => {
  it('aceita soma 100', () => expect(validateWeights(DEFAULT_WEIGHTS)).toBeNull());
  it('rejeita soma diferente de 100', () => expect(validateWeights({ ...DEFAULT_WEIGHTS, need: 31 })).toMatch(/soma/));
  it('rejeita peso negativo', () => expect(validateWeights({ ...DEFAULT_WEIGHTS, need: -5, segment: 60 })).toMatch(/inválido/));
});

const icp = { segments: ['oficina mecanica'], cnaePrefixes: ['4520'], cities: ['Curitiba'], states: ['PR'], sizes: ['ME'] };

describe('cálculo do score', () => {
  it('dados ausentes não geram pontuação positiva (CT053)', () => {
    const r = computeScore({}, DEFAULT_WEIGHTS, { icp });
    expect(r.score).toBe(0);
    expect(r.band).toBe('POOR');
    expect(r.missing.length).toBeGreaterThan(0);
  });

  it('pontuação mínima com empresa fora do ICP (CT049)', () => {
    const r = computeScore({ segment: 'Padaria', city: 'Manaus', state: 'AM', size: 'GRANDE' }, DEFAULT_WEIGHTS, { icp });
    expect(r.score).toBe(0);
  });

  it('pontuação máxima com tudo confirmado (CT050)', () => {
    const r = computeScore(
      {
        segment: 'Oficina mecânica', cnae: '4520-0/01', city: 'Curitiba', state: 'PR', size: 'ME',
        openedAt: new Date('2026-06-01'), websiteStatus: 'NOT_IDENTIFIED', social: {},
        phone: '(41) 3333-4444', email: 'contato@oficina.com.br', signals: [{ key: 'recent_signal' }],
      },
      DEFAULT_WEIGHTS,
      { icp, now: new Date('2026-12-18'), recentActivityAt: new Date('2026-12-01'), confirmedNeeds: ['no_website', 'no_social'] },
    );
    expect(r.score).toBe(100);
    expect(r.band).toBe('MAX_PRIORITY');
  });

  it('hipótese vale menos que necessidade confirmada', () => {
    const base = { websiteStatus: 'NOT_IDENTIFIED' as const, social: {} };
    const hyp = computeScore(base, DEFAULT_WEIGHTS, { icp });
    const conf = computeScore(base, DEFAULT_WEIGHTS, { icp, confirmedNeeds: ['no_website'] });
    expect(conf.score).toBeGreaterThan(hyp.score);
  });

  it('pesos configuráveis alteram o resultado (CT054)', () => {
    const c = { segment: 'Oficina mecânica' };
    const a = computeScore(c, DEFAULT_WEIGHTS, { icp }).score;
    const b = computeScore(c, { ...DEFAULT_WEIGHTS, segment: 50, need: 5 }, { icp }).score;
    expect(b).toBeGreaterThan(a);
  });

  it('e-mail de provedor gratuito não conta como canal corporativo', () => {
    const r = computeScore({ email: 'x@gmail.com' }, DEFAULT_WEIGHTS, { icp });
    expect(r.factors.find((f) => f.key === 'channel')!.points).toBe(0);
  });

  it('valida telefone brasileiro', () => {
    expect(validPhone('(41) 99999-8888')).toBe(true);
    expect(validPhone('+55 41 3333-4444')).toBe(true);
    expect(validPhone('123')).toBe(false);
  });
});
