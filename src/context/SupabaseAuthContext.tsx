"use client";

import React, { createContext, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { User } from '@supabase/supabase-js';
import { supabase } from '@/utils/supabase';
import { readCachedProfile, writeCachedProfile } from '@/utils/profile-cache';

// Define the Profile type matching your database schema
export interface Profile {
  user_id: string;
  name: string;
  role: 'student' | 'admin' | 'teacher';
  custom_bg_url: string | null;
  avatar_url?: string | null;
  name_confirmed?: boolean;
  created_at: string;
}

interface AuthContextType {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  profileReady: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signInWithGoogle: (nextPath?: string) => Promise<void>;
  updateDisplayName: (name: string) => Promise<void>;
  finishAccount: (details: { name: string; email: string; password: string }) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  profile: null,
  loading: true,
  profileReady: false,
  signIn: async () => {},
  signInWithGoogle: async () => {},
  updateDisplayName: async () => {},
  finishAccount: async () => {},
  signOut: async () => {},
  refreshProfile: async () => {},
});

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [profileReady, setProfileReady] = useState(false);
  const authReadyRef = useRef(false);

  const withTimeout = async (promise: PromiseLike<any>, ms: number, label: string): Promise<any> => {
    let timeoutId: NodeJS.Timeout | null = null;
    try {
      return await Promise.race([
        Promise.resolve(promise),
        new Promise<never>((_, reject) => {
          timeoutId = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
        }),
      ]);
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  };

  const createProfile = async (userId: string, email: string): Promise<Profile | null> => {
    try {
      const newProfile: Profile = {
        user_id: userId,
        name: email.split('@')[0], // Use email prefix as fallback name
        role: 'student',
        custom_bg_url: null,
        name_confirmed: false,
        created_at: new Date().toISOString(),
      };

      const { data, error } = await supabase
        .from('profiles')
        .insert([newProfile])
        .select()
        .single();

      if (error) {
        console.error('Error creating profile:', error.message);
        return null;
      }

      console.log('Auto-created profile for user:', userId);
      return data as Profile;
    } catch (err) {
      console.error('Unexpected error creating profile:', err);
      return null;
    }
  };

  const fetchProfile = async (userId: string, email?: string) => {
    try {
      const { data, error } = await withTimeout(
        supabase
          .from('profiles')
          .select('*')
          .eq('user_id', userId)
          .single(),
        8000,
        'Profile fetch'
      );
        
      if (error) {
        if (email) {
          console.warn('Profile not found for user, attempting auto-creation...');
          const createdProfile = await createProfile(userId, email);
          setProfile(createdProfile);
          if (createdProfile) writeCachedProfile(createdProfile);
        } else {
          console.error('Error fetching profile:', error.message);
        }
      } else {
        const nextProfile = data as Profile;
        setProfile(nextProfile);
        writeCachedProfile(nextProfile);
      }
    } catch (err) {
      console.error('Unexpected error fetching profile:', err);
    } finally {
      setProfileReady(true);
    }
  };

  useEffect(() => {
    // Last-resort failsafe so UI never gets stuck forever on Loading...
    const loadingFailsafe = setTimeout(() => {
      setLoading(false);
    }, 12000);

    // 1. Get initial session
    const initializeAuth = async () => {
      try {
        const { data: { session }, error } = await withTimeout(
          supabase.auth.getSession(),
          8000,
          'Auth session lookup'
        );
        
        if (error) {
          console.error('Error getting session:', error.message);
        }

        const currentUser = session?.user ?? null;
        setUser(currentUser);
        
        if (currentUser) {
          const cached = readCachedProfile();
          if (cached?.user_id === currentUser.id) setProfile(cached);
          // Unblock UI immediately once session exists, then refresh the profile in the background.
          setLoading(false);
          void fetchProfile(currentUser.id, currentUser.email);
        } else {
          // CRITICAL: No session found - must explicitly clear loading
          setProfile(null);
          setProfileReady(true);
          setLoading(false);
        }
      } catch (err) {
        console.error('Initialization auth error:', err);
        setProfileReady(true);
        setLoading(false);
      } finally {
        authReadyRef.current = true;
      }
    };

    initializeAuth();

    // 2. Listen for auth changes (login, logout, token refresh)
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        try {
          const currentUser = session?.user ?? null;
          if (event === 'SIGNED_OUT') {
            setUser(null);
            setProfile(null);
            setProfileReady(true);
            setLoading(false);
            return;
          }

          if (!currentUser) {
            if (!authReadyRef.current) {
              return;
            }

            // Recheck once before clearing state to handle transient null sessions.
            const { data: { session: latestSession } } = await withTimeout(
              supabase.auth.getSession(),
              5000,
              'Auth session recheck'
            );

            const resolvedUser = latestSession?.user ?? null;
            if (!resolvedUser) {
              setUser(null);
              setProfile(null);
              setProfileReady(true);
              setLoading(false);
              return;
            }

            setUser(resolvedUser);
            setProfileReady(false);
            setLoading(false);
            void fetchProfile(resolvedUser.id, resolvedUser.email);
            return;
          }

          setUser(currentUser);
          setProfileReady(false);
          setLoading(false);
          void fetchProfile(currentUser.id, currentUser.email);
        } catch (err) {
          console.error('Auth change handling error:', err);
          setLoading(false); // Ensure loading stops on error too
        }
      }
    );

    // Cleanup subscription
    return () => {
      clearTimeout(loadingFailsafe);
      subscription.unsubscribe();
    };
  }, []);

  const signInWithGoogle = async (nextPath = "/") => {
    const safePath = nextPath.startsWith("/") ? nextPath : "/";
    const redirectTo = `${window.location.origin}${safePath}`;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        queryParams: {
          prompt: 'select_account',
        },
      },
    });

    if (error) {
      console.error('Error starting Google sign-in:', error.message);
      throw error;
    }
  };

  const updateDisplayName = async (name: string) => {
    if (!user) {
      throw new Error('Sign in before choosing a name.');
    }

    const trimmed = name.trim();
    if (!trimmed) {
      throw new Error('Enter a name.');
    }

    const { data, error } = await supabase
      .from('profiles')
      .upsert(
        {
          user_id: user.id,
          name: trimmed,
          name_confirmed: true,
        },
        { onConflict: 'user_id' }
      )
      .select('*')
      .single();

    if (error) {
      throw error;
    }

    const nextProfile = data as Profile;
    setProfile(nextProfile);
    writeCachedProfile(nextProfile);
    setProfileReady(true);
  };

  const finishAccount = async ({
    name,
    email,
    password,
  }: {
    name: string;
    email: string;
    password: string;
  }) => {
    if (!user) {
      throw new Error("Sign in with Google before finishing your account.");
    }

    const nextEmail = email.trim().toLowerCase();
    const currentEmail = user.email?.trim().toLowerCase() ?? "";
    const { error: passwordError } = await supabase.auth.updateUser({ password });
    if (passwordError) {
      throw passwordError;
    }

    if (nextEmail && nextEmail !== currentEmail) {
      const { error: emailError } = await supabase.auth.updateUser({ email: nextEmail });
      if (emailError) {
        throw emailError;
      }
    }

    await updateDisplayName(name);
  };

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      console.error('Error signing in:', error.message);
      throw error; // Throw error so the UI can catch and display it
    }
  };

  const signOut = async () => {
    setLoading(true);
    const { error } = await supabase.auth.signOut();
    if (error) {
      console.error('Error signing out:', error.message);
      setLoading(false);
    } else {
      setUser(null);
      setProfile(null);
      writeCachedProfile(null);
      setLoading(false);
      router.push('/login'); // Force redirect
    }
  };

  const refreshProfile = async () => {
    if (user) await fetchProfile(user.id);
  };

  return (
    <AuthContext.Provider value={{ user, profile, loading, profileReady, signIn, signInWithGoogle, updateDisplayName, finishAccount, signOut, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
};

// Custom hook to use the auth context
export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
