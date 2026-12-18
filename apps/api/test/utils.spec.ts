import { describe, expect, it } from 'vitest';
import { dedupeKey, domainOf, formatPhone, isValidCnpj, normalizePhone, normalizeSize } from '../src/domain/utils';

describe('utilitários de domínio', () => {
  it('valida CNPJ real e rejeita inválidos', () => {
    expect(isValidCnpj('00.000.000/0001-91')).toBe(true);
    expect(isValidCnpj('11.111.111/1111-11')).toBe(false);
    expect(isValidCnpj('12.345.678/0001-00')).toBe(false);
    expect(isValidCnpj('abc')).toBe(false);
  });
  it('normaliza telefone brasileiro', () => {
    expect(normalizePhone('+55 (41) 99999-8888')).toBe('41999998888');
    expect(formatPhone('4133334444')).toBe('(41) 3333-4444');
  });
  it('gera chave de deduplicação estável', () => {
    expect(dedupeKey({ name: 'Oficina São João', city: 'Curitiba' })).toBe(dedupeKey({ name: ' oficina sao joao ', city: 'curitiba' }));
    expect(dedupeKey({ name: 'x', cnpj: '00.000.000/0001-91' })).toBe('cnpj:00000000000191');
  });
  it('extrai domínio e normaliza porte', () => {
    expect(domainOf('https://www.Exemplo.com.br/a')).toBe('exemplo.com.br');
    expect(normalizeSize('MICRO EMPRESA')).toBe('ME');
  });
});
