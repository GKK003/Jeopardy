import type { Player, UserHistory } from '../types';
import { deleteActiveGame } from './gamePersistence';
import { supabase, supabaseConfigured } from './supabaseClient';

const key = (userId: string) => `jeopardy.history.v1.${userId}`;
const pendingKey = (userId: string) => `jeopardy.pending.v1.${userId}`;
const pendingGameKey = (userId: string) => `jeopardy.pendingGames.v1.${userId}`;
const emptyHistory = (): UserHistory => ({ playedQuestionIds: [], gamesCompleted: 0, questionsPlayed: 0 });
function writeHistory(userId: string, history: UserHistory): void { localStorage.setItem(key(userId), JSON.stringify(history)); }
function readPending(userId: string): string[] { try { return JSON.parse(localStorage.getItem(pendingKey(userId)) || '[]'); } catch { return []; } }
function queuePending(userId: string, id: string): void { const ids=readPending(userId); if(!ids.includes(id))localStorage.setItem(pendingKey(userId),JSON.stringify([...ids,id])); }
export function getHistory(userId: string): UserHistory { try { return JSON.parse(localStorage.getItem(key(userId)) || 'null') || emptyHistory(); } catch { return emptyHistory(); } }
export async function syncHistory(userId: string): Promise<UserHistory> {
  if (!supabaseConfigured || !supabase) return getHistory(userId);
  const pending=readPending(userId);
  let pendingQuestionsSynced=true;
  if(pending.length){const sent=await supabase.from('played_questions').upsert(pending.map(question_id=>({user_id:userId,question_id})),{onConflict:'user_id,question_id',ignoreDuplicates:true});pendingQuestionsSynced=!sent.error;if(pendingQuestionsSynced)localStorage.removeItem(pendingKey(userId));}
  let pendingGames:{id:string;user_id:string;players:Player[];played_question_ids:string[]}[]=[];
  try{pendingGames=JSON.parse(localStorage.getItem(pendingGameKey(userId))||'[]');}catch{pendingGames=[];}
  let pendingGamesSynced=true;
  if(pendingGames.length){const sent=await supabase.from('game_history').upsert(pendingGames,{onConflict:'id',ignoreDuplicates:true});pendingGamesSynced=!sent.error;if(pendingGamesSynced){localStorage.removeItem(pendingGameKey(userId));await deleteActiveGame(userId);}}
  const ids:string[]=[];
  for(let offset=0;;offset+=1000){const page=await supabase.from('played_questions').select('question_id').eq('user_id',userId).range(offset,offset+999);if(page.error){console.error('მოთამაშის ისტორიის ჩატვირთვა ვერ მოხერხდა.');return getHistory(userId);}ids.push(...(page.data||[]).map(row=>row.question_id));if((page.data||[]).length<1000)break;}
  const games = await supabase.from('game_history').select('id',{count:'exact',head:true}).eq('user_id',userId);
  if (games.error) { console.error('მოთამაშის ისტორიის ჩატვირთვა ვერ მოხერხდა.'); return getHistory(userId); }
  const mergedIds = pendingQuestionsSynced ? ids : [...new Set([...ids,...pending])];
  const history = { playedQuestionIds: mergedIds, questionsPlayed: mergedIds.length, gamesCompleted: (games.count || 0) + (pendingGamesSynced ? 0 : pendingGames.length) };
  writeHistory(userId, history);
  return history;
}
export async function markPlayed(userId: string, id: string): Promise<void> {
  const history = getHistory(userId);
  if (history.playedQuestionIds.includes(id)) return;
  history.playedQuestionIds.push(id); history.questionsPlayed += 1; writeHistory(userId, history);
  if (supabaseConfigured && supabase) { const {error}=await supabase.from('played_questions').upsert({ user_id: userId, question_id: id }, { onConflict: 'user_id,question_id', ignoreDuplicates: true }); if(error){queuePending(userId,id);console.error('კითხვა ვერ შეინახა ისტორიაში.');} }
}
export async function markGameCompleted(userId: string, players: Player[], playedQuestionIds: string[]): Promise<void> {
  const history = getHistory(userId); history.gamesCompleted += 1; writeHistory(userId, history);
  if (!supabaseConfigured || !supabase) return;
  const entry={id:crypto.randomUUID(),user_id:userId,players,played_question_ids:playedQuestionIds};
  try{localStorage.setItem(pendingGameKey(userId),JSON.stringify([...JSON.parse(localStorage.getItem(pendingGameKey(userId))||'[]'),entry]));}catch{/* Match has already been saved remotely while playing. */}
  const { error } = await supabase.from('game_history').insert(entry);
  if (error) console.error('თამაშის შედეგების შენახვა ვერ მოხერხდა.');
  else {const pending=pendingGamesFor(userId).filter(game=>game.id!==entry.id);if(pending.length)localStorage.setItem(pendingGameKey(userId),JSON.stringify(pending));else localStorage.removeItem(pendingGameKey(userId));}
  await deleteActiveGame(userId);
}
function pendingGamesFor(userId:string):{id:string;user_id:string;players:Player[];played_question_ids:string[]}[]{try{return JSON.parse(localStorage.getItem(pendingGameKey(userId))||'[]');}catch{return[];}}
export function clearHistory(userId: string): void {
  localStorage.removeItem(key(userId));
  localStorage.removeItem(pendingKey(userId));localStorage.removeItem(pendingGameKey(userId));
  if (supabaseConfigured && supabase) void Promise.all([
    supabase.from('played_questions').delete().eq('user_id', userId),
    supabase.from('game_history').delete().eq('user_id', userId),
  ]).then(results => { if (results.some(result => result.error)) console.error('ისტორიის გასუფთავება ვერ მოხერხდა.'); });
}
