'use client';
/**
 * The customer app's side of Penguin Run: the home screen's figures and the calls a run makes. The run itself is timed
 * by the server, which also caps what it credits (src/lib/domain/game.ts).
 */
import useSWR from 'swr';
import type { AdCompleteDto, AdStartDto, GameClaimDto, GameStateDto, LeaderboardDto, RunResultDto, RunStartDto } from '@/lib/contracts/game';
import { api } from './client';

export const GAME_STATE_KEY = '/api/me/game';

export const useGame = () => useSWR<GameStateDto>(GAME_STATE_KEY);

/** This week's top scorers and the customer's own place. */
export const useLeaderboard = () => useSWR<LeaderboardDto>('/api/me/game/leaderboard');

export const gameApi = {
  start: () => api.post<RunStartDto>('/api/me/game/runs'),
  finish: (runId: string, body: { coins: number; missed: number; distance: number }) => api.post<RunResultDto>(`/api/me/game/runs/${runId}/finish`, body),
  showAd: (runId: string) => api.post<{ show: AdStartDto }>(`/api/me/game/runs/${runId}/ads`).then((r) => r.show),
  adWatched: (viewId: string) => api.post<AdCompleteDto>(`/api/me/game/ads/${viewId}/complete`),
  claim: () => api.post<GameClaimDto>('/api/me/game/claim'),
};
