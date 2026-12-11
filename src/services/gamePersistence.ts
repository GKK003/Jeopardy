import type { SavedGameState } from '../types';
import { supabase, supabaseConfigured } from './supabaseClient';

const LOCAL_KEY = 'jeopardy.game.v1';
type StoredState = { savedAt: number; state: SavedGameState };
function normalizeState(raw: SavedGameState & { wrongPlayers?: string[] }): SavedGameState {
  if (raw.playerOutcomes) return raw;
  const wrong = new Set(raw.wrongPlayers || []);
  return { ...raw, playerOutcomes: Object.fromEntries(raw.players.map(player => [player.id, wrong.has(player.id) ? 'wrong' : 'pass'])) };
}
function readLocal(): StoredState | null { try { const value = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null'); return value?.state ? value as StoredState : null; } catch { return null; } }
function writeLocal(state: SavedGameState, savedAt = Date.now()): void { localStorage.setItem(LOCAL_KEY, JSON.stringify({ savedAt, state } satisfies StoredState)); }
export function cachedGame(userId: string | null): SavedGameState | null { const value = readLocal(); return value?.state.userId === userId ? normalizeState(value.state as SavedGameState & {wrongPlayers?:string[]}) : null; }
export function saveGameState(state: SavedGameState): void {
  const savedAt = Date.now();
  try { writeLocal(state, savedAt); } catch { /* Remote persistence remains available if local storage is full. */ }
  if (!supabaseConfigured || !supabase || !state.userId || state.screen !== 'game') return;
  void supabase.from('active_game_states').upsert({ user_id: state.userId, state, updated_at: new Date(savedAt).toISOString() }).then(({ error }) => { if (error) console.error('თამაშის შენახვა ვერ მოხერხდა.'); });
}
export async function restoreGameState(userId: string | null): Promise<SavedGameState | null> {
  const local = readLocal();
  const matchingLocal = local?.state.userId === userId ? local : null;
  if (!supabaseConfigured || !supabase || !userId) return matchingLocal?.state || null;
  const { data, error } = await supabase.from('active_game_states').select('state,updated_at').eq('user_id', userId).maybeSingle();
  if (error) { console.error('შენახული თამაში ვერ ჩაიტვირთა.'); return matchingLocal?.state || null; }
  const remote = data?.state ? normalizeState(data.state as SavedGameState & {wrongPlayers?:string[]}) : undefined;
  const remoteAt = data?.updated_at ? Date.parse(data.updated_at) : 0;
  if (remote && remote.userId === userId && remoteAt > (matchingLocal?.savedAt || 0)) { writeLocal(remote, remoteAt); return remote; }
  if (matchingLocal) return matchingLocal.state;
  if (remote && remote.userId === userId) { writeLocal(remote, remoteAt || Date.now()); return remote; }
  return null;
}
export async function deleteActiveGame(userId: string): Promise<void> {
  if (supabaseConfigured && supabase) await supabase.from('active_game_states').delete().eq('user_id', userId);
}
