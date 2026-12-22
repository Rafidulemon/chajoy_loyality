'use client';

import { useMemo } from 'react';
import useSWR from 'swr';
import type { BranchDto } from '@/lib/contracts/dto';
import { toBranch, type BranchView } from './adapters';

/** ChaJoy's outlets with their opening hours (public). Loaded when a screen opens; the customer app's Refresh reloads it too. */
export function useBranches(): { branches: BranchView[]; loading: boolean } {
  const { data, isLoading } = useSWR<BranchDto[]>('/api/branches');
  const branches = useMemo(() => (data ?? []).map(toBranch), [data]);
  return { branches, loading: isLoading };
}
