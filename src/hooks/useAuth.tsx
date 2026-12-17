import { useState, useEffect, createContext, useContext, ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { disableNativePushForCurrentUser } from '@/lib/nativePush';
import { User, Session } from '@supabase/supabase-js';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  isRecovering: boolean;
  signUp: (email: string, password: string, displayName: string) => Promise<{ error: Error | null; needsEmailConfirmation: boolean }>;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<{ error: Error | null }>;
  updatePassword: (newPassword: string) => Promise<{ error: Error | null }>;
  resendConfirmationEmail: (email: string) => Promise<{ error: Error | null }>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [isRecovering, setIsRecovering] = useState(false);
  const queryClient = useQueryClient();

  useEffect(() => {
    let active = true;
    let receivedAuthEvent = false;
    let previousUserId: string | undefined;
    const applySession = (next: Session | null) => {
      if (!active) return;
      if (previousUserId && previousUserId !== next?.user.id) queryClient.clear();
      previousUserId = next?.user.id;
      setSession(next);
      setUser(next?.user ?? null);
      setLoading(false);
    };
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === 'PASSWORD_RECOVERY') setIsRecovering(true);
      if (event === 'SIGNED_OUT') setIsRecovering(false);
      receivedAuthEvent = true;
      applySession(next);
    });
    supabase.auth.getSession().then(({ data, error }) => {
      if (!receivedAuthEvent) applySession(error ? null : data.session);
    }).catch(() => {
      if (!receivedAuthEvent) applySession(null);
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, [queryClient]);

  const signUp = async (email: string, password: string, displayName: string) => {
    const redirect = new URL('/auth?verified=true', window.location.origin);
    const invite = new URLSearchParams(window.location.search).get('join');
    if (invite) redirect.searchParams.set('join', invite);
    const redirectUrl = redirect.toString();
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { display_name: displayName },
        emailRedirectTo: redirectUrl,
      }
    });

    const needsEmailConfirmation = !error && !!data?.user && !data.session;

    return { error: error as Error | null, needsEmailConfirmation: !!needsEmailConfirmation };
  };

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    return { error: error as Error | null };
  };

  const signOut = async () => {
    try {
      await disableNativePushForCurrentUser();
    } catch (error) {
      console.warn('Could not disable native push before sign out', error);
    }
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  };

  const resetPassword = async (email: string) => {
    const redirectUrl = `${window.location.origin}/auth?mode=reset`;
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: redirectUrl,
    });
    return { error: error as Error | null };
  };

  const updatePassword = async (newPassword: string) => {
    const { error } = await supabase.auth.updateUser({
      password: newPassword,
    });
    if (!error) setIsRecovering(false);
    return { error: error as Error | null };
  };

  const resendConfirmationEmail = async (email: string) => {
    const redirect = new URL('/auth?verified=true', window.location.origin);
    const invite = new URLSearchParams(window.location.search).get('join');
    if (invite) redirect.searchParams.set('join', invite);
    const redirectUrl = redirect.toString();
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: {
        emailRedirectTo: redirectUrl,
      }
    });
    return { error: error as Error | null };
  };

  return (
    <AuthContext.Provider value={{ user, session, loading, isRecovering, signUp, signIn, signOut, resetPassword, updatePassword, resendConfirmationEmail }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
