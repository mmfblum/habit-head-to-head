import { describe, expect, it } from 'vitest';
import { meetsPasswordRequirements } from '@/lib/passwordPolicy';
describe('password policy', () => {
  it('accepts exactly seven characters with all four classes', () => {
    expect(meetsPasswordRequirements('Zri#42a')).toBe(true);
  });
  it('accepts longer unique passwords', () => {
    expect(meetsPasswordRequirements('ZrizinLocalTest#42')).toBe(true);
  });
  it('rejects short or incomplete passwords', () => {
    for (const candidate of ['Ab1#xy', 'abc123!', 'ABC123!', 'Abcdef!', 'Abc1234', 'Abc123 ']) {
      expect(meetsPasswordRequirements(candidate)).toBe(false);
    }
  });
});
