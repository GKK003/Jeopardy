import type { Account } from '../types';
import { supabase, supabaseConfigured } from './supabaseClient';

const ACCOUNTS = 'jeopardy.accounts.v1';
const SESSION = 'jeopardy.session.v1';
const PROFILE_CACHE = 'jeopardy.profile.v1';
function readAccounts(): Account[] { try { return JSON.parse(localStorage.getItem(ACCOUNTS) || '[]'); } catch { return []; } }
function localizedAuthError(message?: string): Error {
  if (message?.toLowerCase().includes('already registered')) return new Error('ამ ელ-ფოსტით ანგარიში უკვე არსებობს.');
  if (message?.toLowerCase().includes('invalid login credentials')) return new Error('ელ-ფოსტა ან პაროლი არასწორია.');
  if (message?.toLowerCase().includes('password should be')) return new Error('პაროლი უნდა შეიცავდეს მინიმუმ 6 სიმბოლოს.');
  return new Error('ავტორიზაცია ვერ შესრულდა. შეამოწმეთ მონაცემები და სცადეთ თავიდან.');
}
function localHash(password: string, salt: string): Promise<string> { return crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']).then(k => crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 120000, hash: 'SHA-256' }, k, 256)).then(bits => Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2, '0')).join('')); }
async function supabaseAccount(id: string, email?: string | null): Promise<Account> {
  if (!supabase) throw new Error('მონაცემთა ბაზასთან კავშირი გამორთულია.');
  const { data, error } = await supabase.from('profiles').select('username').eq('id', id).single();
  if (error) throw new Error('პროფილის მონაცემები ვერ ჩაიტვირთა. გაუშვით Supabase მონაცემთა ბაზის მიგრაცია.');
  const account = { id, username: data.username, login: email || '' };
  localStorage.setItem(PROFILE_CACHE, JSON.stringify(account));
  return account;
}
export async function register(username: string, login: string, password: string): Promise<Account> {
  if (supabaseConfigured && supabase) {
    const { data, error } = await supabase.auth.signUp({ email: login, password, options: { data: { username }, emailRedirectTo: window.location.origin } });
    if (error) throw localizedAuthError(error.message);
    if (!data.user) throw new Error('რეგისტრაცია ვერ დასრულდა. სცადეთ თავიდან.');
    if (!data.session) throw new Error('ანგარიში შეიქმნა. შესასვლელად დაადასტურეთ ელ-ფოსტაზე გამოგზავნილი ბმული.');
    return supabaseAccount(data.user.id, data.user.email);
  }
  const accounts = readAccounts();
  if (accounts.some(a => a.login.toLocaleLowerCase() === login.toLocaleLowerCase())) throw new Error('ეს ელ-ფოსტა ან ლოგინი უკვე გამოყენებულია.');
  const passwordSalt = crypto.randomUUID();
  const account = { id: crypto.randomUUID(), username, login, passwordSalt, passwordHash: await localHash(password, passwordSalt) };
  localStorage.setItem(ACCOUNTS, JSON.stringify([...accounts, account]));
  localStorage.setItem(SESSION, account.id);
  localStorage.setItem(PROFILE_CACHE, JSON.stringify(account));
  return account;
}
export async function signIn(login: string, password: string): Promise<Account> {
  if (supabaseConfigured && supabase) {
    const { data, error } = await supabase.auth.signInWithPassword({ email: login, password });
    if (error || !data.user) throw localizedAuthError(error?.message);
    return supabaseAccount(data.user.id, data.user.email);
  }
  const account = readAccounts().find(a => a.login.toLocaleLowerCase() === login.toLocaleLowerCase());
  if (!account || !account.passwordSalt || await localHash(password, account.passwordSalt) !== account.passwordHash) throw new Error('მონაცემები არასწორია. შეამოწმეთ ლოგინი და პაროლი.');
  localStorage.setItem(SESSION, account.id); localStorage.setItem(PROFILE_CACHE, JSON.stringify(account)); return account;
}
export function currentUser(): Account | null {
  if (supabaseConfigured) { try { return JSON.parse(localStorage.getItem(PROFILE_CACHE) || 'null'); } catch { return null; } }
  const id = localStorage.getItem(SESSION); return readAccounts().find(a => a.id === id) || null;
}
export async function loadCurrentUser(): Promise<Account | null> {
  if (!supabaseConfigured || !supabase) return currentUser();
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error || !session?.user) { localStorage.removeItem(PROFILE_CACHE); return null; }
  return supabaseAccount(session.user.id, session.user.email);
}
export function onAuthChange(callback: (account: Account | null) => void): () => void {
  if (!supabaseConfigured || !supabase) return () => {};
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    window.setTimeout(() => { if (!session?.user) { localStorage.removeItem(PROFILE_CACHE); callback(null); } else void supabaseAccount(session.user.id, session.user.email).then(callback).catch(() => callback(null)); }, 0);
  });
  return () => data.subscription.unsubscribe();
}
export function signOut(): void {
  if (supabaseConfigured && supabase) void supabase.auth.signOut();
  localStorage.removeItem(SESSION); localStorage.removeItem(PROFILE_CACHE);
}
