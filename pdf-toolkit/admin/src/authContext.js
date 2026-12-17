import { createContext, useContext } from 'react';
export const Auth = createContext(null);
export const useAdmin = () => useContext(Auth);
