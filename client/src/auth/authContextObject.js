import { createContext } from 'react';

// The React context behind <AuthProvider> (AuthContext.jsx) and useAuth()
// (useAuth.js). Kept in its own file so AuthContext.jsx only exports a
// component, which Vite's fast refresh needs.
export const AuthContext = createContext(null);
