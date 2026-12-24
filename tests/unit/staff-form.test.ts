import { describe, expect, it } from 'vitest';
import { formOutlets } from '@/lib/domain/permissions';

const outlets = [{ id: 'badda' }, { id: 'mirpur-10', main: true }, { id: 'gulshan-2' }];

describe('formOutlets (the outlets ticked in the staff form)', () => {
  it('starts a cashier at the main outlet, or the first one when none is main', () => {
    expect(formOutlets('CASHIER', null, outlets)).toEqual(['mirpur-10']);
    expect(formOutlets('CASHIER', null, [{ id: 'badda' }, { id: 'wari' }])).toEqual(['badda']);
  });

  it('never ticks an outlet nobody chose for a branch owner or a manager', () => {
    expect(formOutlets('BRANCH_OWNER', null, outlets)).toEqual([]);
    expect(formOutlets('MANAGER', null, outlets)).toEqual([]);
  });

  it('ticks the only outlet there is', () => {
    expect(formOutlets('BRANCH_OWNER', null, [{ id: 'badda' }])).toEqual(['badda']);
  });

  it('keeps what was picked, and nothing when everything was unticked', () => {
    expect(formOutlets('BRANCH_OWNER', ['gulshan-2', 'badda'], outlets)).toEqual(['gulshan-2', 'badda']);
    expect(formOutlets('BRANCH_OWNER', [], outlets)).toEqual([]);
  });

  it('gives a cashier one outlet: the first picked, or the main one again when none is left', () => {
    expect(formOutlets('CASHIER', ['gulshan-2', 'badda'], outlets)).toEqual(['gulshan-2']);
    expect(formOutlets('CASHIER', [], outlets)).toEqual(['mirpur-10']);
  });

  it('gives no outlets to roles that see them all, and copes before the outlets have loaded', () => {
    expect(formOutlets('ADMIN', ['badda'], outlets)).toEqual([]);
    expect(formOutlets('SUPER_ADMIN', null, outlets)).toEqual([]);
    expect(formOutlets('CASHIER', null, [])).toEqual([]);
  });
});
