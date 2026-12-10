import { useContext } from 'react';
import { AuthContext } from './authContextObject.js';

// The logged-in state and actions from <AuthProvider>:
//   const { user, isLoggedIn, login, signup, logout } = useAuth();
export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth() must be used inside <AuthProvider>.');
  return auth;
}
