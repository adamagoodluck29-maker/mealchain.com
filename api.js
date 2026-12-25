const API = "/api";
export function getToken(){ return localStorage.getItem("jcn_token"); }
export async function api(path, options = {}) {
  const headers = { "Content-Type":"application/json", ...(options.headers || {}) };
  if (getToken()) headers.Authorization = `Bearer ${getToken()}`;
  const response = await fetch(`${API}${path}`, { ...options, headers });
  const data = await response.json().catch(()=>({}));
  if (!response.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}
export function setSession(data) {
  localStorage.setItem("jcn_token",data.token);
  localStorage.setItem("jcn_user",JSON.stringify(data.user));
}
export function getUser(){
  try { return JSON.parse(localStorage.getItem("jcn_user") || "null"); } catch { return null; }
}
export function clearSession(){
  localStorage.removeItem("jcn_token");
  localStorage.removeItem("jcn_user");
}