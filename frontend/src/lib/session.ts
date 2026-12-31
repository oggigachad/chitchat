let access = '';
export const sessionToken = () => access;
export const setSessionToken = (value: string) => { access = value; };

export function rememberAccounts(accounts: any[]) {
  const display = accounts.filter(a => a.user?.id).map(({user}) => ({
    user: {id:user.id, username:user.username, fullName:user.fullName, avatarUrl:user.avatarUrl}
  }));
  localStorage.setItem('chitchat_saved_accounts', JSON.stringify(display));
}

export async function sessionRequest(userId: string, end = false, legacy?: string) {
  const response = await fetch(end ? '/api/auth/end-session' : '/api/auth/refresh', {
    method: 'POST', headers: {'Content-Type':'application/json','X-ChitChat-Session':'1'},
    body: JSON.stringify({userId, refreshToken: legacy}), keepalive: end,
  });
  if (!response.ok) return null;
  return response.json();
}

export async function restoreSession() {
  const legacy = localStorage.getItem('chitchat_refresh_token') || undefined;
  const previous = localStorage.getItem('chitchat_access_token');
  localStorage.removeItem('chitchat_access_token');
  localStorage.removeItem('chitchat_refresh_token');
  const raw = localStorage.getItem('chitchat_saved_accounts');
  localStorage.removeItem('chitchat_saved_accounts');
  let accounts: any[] = [];
  try { accounts = JSON.parse(raw || '[]'); } catch { accounts = []; }
  rememberAccounts(Array.isArray(accounts) ? accounts : []);
  const user = JSON.parse(localStorage.getItem('chitchat_current_user') || 'null');
  if (!user?.id) return;
  if (previous && !legacy) {
    access = previous;
    return;
  }
  const data = await sessionRequest(user.id, false, legacy);
  if (data?.accessToken && data.user.id === user.id) {
    access = data.accessToken;
    localStorage.setItem('chitchat_current_user',JSON.stringify(data.user));
  } else localStorage.removeItem('chitchat_current_user');
}
