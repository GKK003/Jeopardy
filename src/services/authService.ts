import type { Account } from '../types';
const ACCOUNTS = 'jeopardy.accounts.v1';
const SESSION = 'jeopardy.session.v1';
function readAccounts(): Account[] { try { return JSON.parse(localStorage.getItem(ACCOUNTS) || '[]'); } catch { return []; } }
async function hashPassword(password: string, salt: string): Promise<string> {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 120000, hash: 'SHA-256' }, material, 256);
  return Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2, '0')).join('');
}
export async function register(username: string, login: string, password: string): Promise<Account> {
  const accounts = readAccounts();
  if (accounts.some(a => a.login.toLocaleLowerCase() === login.toLocaleLowerCase())) throw new Error('ეს ელ-ფოსტა ან ლოგინი უკვე გამოყენებულია.');
  const passwordSalt = crypto.randomUUID();
  const account = { id: crypto.randomUUID(), username, login, passwordSalt, passwordHash: await hashPassword(password, passwordSalt) };
  localStorage.setItem(ACCOUNTS, JSON.stringify([...accounts, account]));
  localStorage.setItem(SESSION, account.id);
  return account;
}
export async function signIn(login: string, password: string): Promise<Account> {
  const account = readAccounts().find(a => a.login.toLocaleLowerCase() === login.toLocaleLowerCase());
  if (account && await hashPassword(password, account.passwordSalt) !== account.passwordHash) throw new Error('მონაცემები არასწორია. შეამოწმეთ ლოგინი და პაროლი.');
  if (!account) throw new Error('მონაცემები არასწორია. შეამოწმეთ ლოგინი და პაროლი.');
  localStorage.setItem(SESSION, account.id); return account;
}
export function currentUser(): Account | null { const id = localStorage.getItem(SESSION); return readAccounts().find(a => a.id === id) || null; }
export function signOut(): void { localStorage.removeItem(SESSION); }
