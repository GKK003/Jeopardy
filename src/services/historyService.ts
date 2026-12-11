import type { UserHistory } from '../types';
const key = (userId: string) => `jeopardy.history.v1.${userId}`;
export function getHistory(userId: string): UserHistory { try { return JSON.parse(localStorage.getItem(key(userId)) || '{"playedQuestionIds":[],"gamesCompleted":0,"questionsPlayed":0}'); } catch { return { playedQuestionIds: [], gamesCompleted: 0, questionsPlayed: 0 }; } }
export function markPlayed(userId: string, id: string): void { const h = getHistory(userId); if (h.playedQuestionIds.includes(id)) return; h.playedQuestionIds.push(id); h.questionsPlayed += 1; localStorage.setItem(key(userId), JSON.stringify(h)); }
export function markGameCompleted(userId: string): void { const h = getHistory(userId); h.gamesCompleted += 1; localStorage.setItem(key(userId), JSON.stringify(h)); }
export function clearHistory(userId: string): void { localStorage.removeItem(key(userId)); }
