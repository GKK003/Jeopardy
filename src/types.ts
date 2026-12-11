export interface QuestionItem { id?: string; theme?: string; q: string; a: string }
export interface DifficultyPool { "10": QuestionItem[]; "20": QuestionItem[]; "30": QuestionItem[]; "40": QuestionItem[]; "50": QuestionItem[] }
export interface CategoryData { id: string; category: string; pool: DifficultyPool }
export interface TriviaDatabase { regularCategories: CategoryData[]; matrixCategory: CategoryData }
export interface Account { id: string; username: string; login: string; passwordHash?: string; passwordSalt?: string }
export interface UserHistory { playedQuestionIds: string[]; gamesCompleted: number; questionsPlayed: number }
export interface Player { id: string; name: string; score: number }
export type PlayerOutcome = 'correct'|'wrong'|'pass';
export interface BoardQuestion { id: string; category: CategoryData; tier: 10 | 20 | 30 | 40 | 50; question: QuestionItem; exhausted: boolean }
export interface SavedGameState {
  screen: 'lobby'|'game'|'results'; userId: string | null; players: Player[]; timerSetting: number;
  board: BoardQuestion[]; playedBoard: Record<string, number|'pass'>; active: BoardQuestion|null;
  revealed: boolean; seconds: number; playerOutcomes: Record<string, PlayerOutcome>;
}
