import React, { createContext, useState, useContext, useEffect } from 'react';
import { authAPI } from '../services/api';

const AuthContext = createContext();

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(localStorage.getItem('token'));
  const [loading, setLoading] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  useEffect(() => {
    let active = true;
    const loadUser = async () => {
      if (token) {
        setLoading(true);
        try {
          const data = await authAPI.getProfile();
          if (!active) return;
          setUser(data.user);
          setIsAuthenticated(true);
        } catch {
          if (!active) return;
          localStorage.removeItem('token');
          setToken(null);
          setUser(null);
          setIsAuthenticated(false);
        }
      }
      if (active) setLoading(false);
    };
    loadUser();
    return () => { active = false; };
  }, [token]);

  useEffect(()=>{const invalidate=()=>{setToken(null);setUser(null);setIsAuthenticated(false);};window.addEventListener('authinvalid',invalidate);return()=>window.removeEventListener('authinvalid',invalidate);},[]);

  const register = async (email, password, name) => {
    const data = await authAPI.register(email, password, name);
    localStorage.setItem('token', data.token);
    setToken(data.token);
    setUser(data.user);
    setIsAuthenticated(true);
    return data;
  };

  const login = async (email, password) => {
    const data = await authAPI.login(email, password);
    localStorage.setItem('token', data.token);
    setToken(data.token);
    setUser(data.user);
    setIsAuthenticated(true);
    return data;
  };

  const logout = () => {
    localStorage.removeItem('token');
    setToken(null);
    setUser(null);
    setIsAuthenticated(false);
  };

  const refreshUser = React.useCallback(async () => {
    if (token) {
      try {
        const data = await authAPI.getProfile();
        if(localStorage.getItem('token')!==token)return;
        setUser(data.user);
        return data.user;
      } catch (error) {
        console.error('Error refreshing user:', error);
      }
    }
  }, [token]);

  const value = {
    user,
    token,
    loading,
    isAuthenticated,
    register,
    login,
    logout,
    refreshUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
