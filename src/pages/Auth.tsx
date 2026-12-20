import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Trophy, Zap, Users, ArrowLeft, Mail, CheckCircle2, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { MIN_PASSWORD_LENGTH, PASSWORD_REQUIREMENTS, meetsPasswordRequirements } from '@/lib/passwordPolicy';

type AuthMode = 'signin' | 'signup' | 'forgot' | 'reset' | 'verify-email' | 'verified';

export default function Auth() {
  const [searchParams] = useSearchParams();
  const [isLoading, setIsLoading] = useState(false);
  const [mode, setMode] = useState<AuthMode>('signin');
  const [pendingEmail, setPendingEmail] = useState<string>('');
  const { signIn, signUp, resetPassword, updatePassword, resendConfirmationEmail, session, user, isRecovering } = useAuth();
  const navigate = useNavigate();
  const inviteCode = searchParams.get('join')?.trim();
  const homePath = inviteCode ? '/?join=' + encodeURIComponent(inviteCode) : '/';

  useEffect(() => {
    if (isRecovering || searchParams.get('mode') === 'reset') {
      setMode(session ? 'reset' : 'forgot');
    } else if (searchParams.get('verified') === 'true' && user?.email_confirmed_at) {
      setMode('verified');
      const timer = window.setTimeout(() => navigate(homePath, { replace: true }), 2000);
      return () => window.clearTimeout(timer);
    }
  }, [searchParams, session, user, navigate, homePath, isRecovering]);

  const handleSignIn = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsLoading(true);
    const formData = new FormData(e.currentTarget);
    const email = formData.get('email') as string;
    const password = formData.get('password') as string;

    const { error } = await signIn(email, password);
    setIsLoading(false);

    if (error) {
      if (error.message.includes('Email not confirmed')) {
        setPendingEmail(email);
        setMode('verify-email');
        toast.error('Please verify your email before signing in');
      } else {
        toast.error(error.message);
      }
    } else {
      toast.success('Welcome back!');
      navigate(homePath, { replace: true });
    }
  };

  const handleSignUp = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsLoading(true);
    const formData = new FormData(e.currentTarget);
    const email = formData.get('email') as string;
    const password = formData.get('password') as string;
    const displayName = formData.get('displayName') as string;

    if (!meetsPasswordRequirements(password)) {
      toast.error(PASSWORD_REQUIREMENTS);
      setIsLoading(false);
      return;
    }

    const { error, needsEmailConfirmation } = await signUp(email, password, displayName);
    setIsLoading(false);

    if (error) {
      if (error.message.includes('already registered')) {
        toast.error('This email is already registered. Try signing in instead.');
      } else {
        toast.error(error.message);
      }
    } else if (needsEmailConfirmation) {
      setPendingEmail(email);
      setMode('verify-email');
      toast.info('If verification is needed, check your email. Already registered? Sign in instead.');
    } else {
      toast.success('Account created! Welcome to the league!');
      navigate(homePath, { replace: true });
    }
  };

  const handleForgotPassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsLoading(true);
    const formData = new FormData(e.currentTarget);
    const email = formData.get('email') as string;

    const { error } = await resetPassword(email);
    setIsLoading(false);

    if (error) {
      toast.error(error.message);
    } else {
      toast.info('If an account exists for that email, a password reset link will be sent.');
      setMode('signin');
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsLoading(true);
    const formData = new FormData(e.currentTarget);
    const password = formData.get('password') as string;
    const confirmPassword = formData.get('confirmPassword') as string;

    if (password !== confirmPassword) {
      toast.error('Passwords do not match');
      setIsLoading(false);
      return;
    }

    if (!meetsPasswordRequirements(password)) {
      toast.error(PASSWORD_REQUIREMENTS);
      setIsLoading(false);
      return;
    }

    const { error } = await updatePassword(password);
    setIsLoading(false);

    if (error) {
      toast.error(error.message);
    } else {
      toast.success('Password updated successfully!');
      navigate(homePath, { replace: true });
    }
  };

  const handleResendEmail = async () => {
    if (!pendingEmail) {
      toast.error('No email address to resend to');
      return;
    }

    setIsLoading(true);
    const { error } = await resendConfirmationEmail(pendingEmail);
    setIsLoading(false);

    if (error) {
      toast.error(error.message);
    } else {
      toast.info('If your account still needs verification, check your inbox.');
    }
  };

  if (mode === 'verified') {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4 pb-24">
        <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="text-center">
          <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', delay: 0.2 }} className="w-20 h-20 rounded-full bg-primary/20 flex items-center justify-center mx-auto mb-6">
            <CheckCircle2 className="w-10 h-10 text-primary" />
          </motion.div>
          <h1 className="text-2xl font-display font-bold mb-2">Email Verified!</h1>
          <p className="text-muted-foreground mb-6">Your account is now active. Redirecting you...</p>
          <Button onClick={() => navigate(homePath, { replace: true })} className="w-full max-w-xs">Continue to App</Button>
        </motion.div>
      </div>
    );
  }

  if (mode === 'verify-email') {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4 pb-24">
        <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} className="text-center mb-8">
          <div className="flex items-center justify-center gap-2 mb-2"><Trophy className="w-10 h-10 text-primary" /><h1 className="text-3xl font-display font-bold gradient-text">Zrizin</h1></div>
        </motion.div>
        <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.1 }} className="w-full max-w-md">
          <Card className="border-border/50 shadow-elevated">
            <CardHeader className="text-center">
              <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', delay: 0.3 }} className="w-16 h-16 rounded-full bg-primary/20 flex items-center justify-center mx-auto mb-4"><Mail className="w-8 h-8 text-primary" /></motion.div>
              <CardTitle className="font-display">Check Your Email</CardTitle>
              <CardDescription className="text-base">If this address needs verification, a link will be sent to</CardDescription>
              {pendingEmail && <p className="font-medium text-foreground mt-1">{pendingEmail}</p>}
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="bg-muted/50 rounded-lg p-4 space-y-2">
                <p className="text-sm text-muted-foreground">Open the verification link in your email to finish signing up.</p>
                {inviteCode && <p className="text-sm">If the invitation doesn’t reopen, tap the original link again or use code <strong className="font-mono break-all">{inviteCode.toUpperCase()}</strong>.</p>}
                <p className="text-sm text-muted-foreground">Already have an account? You may be able to sign in without a new email.</p>
              </div>
              <div className="space-y-3">
                <Button variant="outline" className="w-full" onClick={handleResendEmail} disabled={isLoading}>
                  {isLoading ? <><RefreshCw className="w-4 h-4 mr-2 animate-spin" />Sending...</> : <><RefreshCw className="w-4 h-4 mr-2" />Resend Verification Email</>}
                </Button>
                <Button variant="ghost" className="w-full" onClick={() => { setMode('signin'); }}><ArrowLeft className="w-4 h-4 mr-2" />Sign In Instead</Button>
              </div>
              <p className="text-xs text-center text-muted-foreground">Didn't receive an email? Check spam, try signing in, or use Forgot password if you already registered.</p>
            </CardContent>
          </Card>
        </motion.div>
      </div>
    );
  }

  if (mode === 'reset') {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4 pb-24">
        <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} className="text-center mb-8">
          <div className="flex items-center justify-center gap-2 mb-2"><Trophy className="w-10 h-10 text-primary" /><h1 className="text-3xl font-display font-bold gradient-text">Zrizin</h1></div>
        </motion.div>
        <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.1 }} className="w-full max-w-md">
          <Card className="border-border/50 shadow-elevated">
            <CardHeader><CardTitle className="font-display">Set New Password</CardTitle><CardDescription>{PASSWORD_REQUIREMENTS}</CardDescription></CardHeader>
            <CardContent>
              <form onSubmit={handleUpdatePassword} className="space-y-4">
                <div className="space-y-2"><Label htmlFor="new-password">New Password</Label><Input id="new-password" name="password" type="password" autoComplete="new-password" placeholder="••••••••" minLength={MIN_PASSWORD_LENGTH} required /></div>
                <div className="space-y-2"><Label htmlFor="confirm-password">Confirm Password</Label><Input id="confirm-password" name="confirmPassword" type="password" autoComplete="new-password" placeholder="••••••••" minLength={MIN_PASSWORD_LENGTH} required /></div>
                <Button type="submit" className="w-full" disabled={isLoading}>{isLoading ? 'Updating...' : 'Update Password'}</Button>
              </form>
            </CardContent>
          </Card>
        </motion.div>
      </div>
    );
  }

  if (mode === 'forgot') {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4 pb-24">
        <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} className="text-center mb-8">
          <div className="flex items-center justify-center gap-2 mb-2"><Trophy className="w-10 h-10 text-primary" /><h1 className="text-3xl font-display font-bold gradient-text">Zrizin</h1></div>
        </motion.div>
        <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.1 }} className="w-full max-w-md">
          <Card className="border-border/50 shadow-elevated">
            <CardHeader>
              <Button variant="ghost" size="sm" className="w-fit -ml-2 mb-2" onClick={() => setMode('signin')}><ArrowLeft className="w-4 h-4 mr-1" />Back to Sign In</Button>
              <CardTitle className="font-display">Reset Password</CardTitle>
              <CardDescription>Enter your email and we'll send you a reset link</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleForgotPassword} className="space-y-4">
                <div className="space-y-2"><Label htmlFor="forgot-email">Email</Label><Input id="forgot-email" name="email" type="email" placeholder="you@example.com" required /></div>
                <Button type="submit" className="w-full" disabled={isLoading}>{isLoading ? 'Sending...' : 'Send Reset Link'}</Button>
              </form>
            </CardContent>
          </Card>
        </motion.div>
      </div>
    );
  }

  return (
    <main className="relative isolate min-h-[100svh] overflow-hidden bg-slate-200 text-slate-900">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10" style={{ background: 'radial-gradient(ellipse at 8% 10%, #f5f8fc 0%, transparent 46%), radial-gradient(ellipse at 88% 80%, #a3b7cd 0%, transparent 50%), linear-gradient(128deg, #dce5ee 0%, #c5d2e0 54%, #95abc1 100%)' }} />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 opacity-[0.28]" style={{ backgroundImage: 'linear-gradient(115deg, transparent 49.7%, #f8fafc 50%, transparent 50.3%), linear-gradient(90deg, #64748b22 1px, transparent 1px), linear-gradient(#64748b22 1px, transparent 1px)', backgroundSize: '100% 100%, 56px 56px, 56px 56px', maskImage: 'linear-gradient(130deg, black, transparent 80%)' }} />
      <div aria-hidden="true" className="pointer-events-none absolute -right-48 -top-56 -z-10 h-[650px] w-[650px] rounded-full border border-white/50 shadow-[0_0_0_48px_#ffffff20,0_0_0_96px_#ffffff14,0_0_0_144px_#ffffff0d]" />
      <div className="mx-auto flex min-h-[100svh] w-full max-w-7xl flex-col px-5 pb-10 pt-[max(1.5rem,env(safe-area-inset-top))] sm:px-10 lg:px-16">
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-slate-900 text-white shadow-lg shadow-slate-900/15"><Zap className="h-5 w-5" fill="currentColor" /></span>
            <span className="font-display text-3xl font-black tracking-tight">Zrizin<span className="text-teal-700">.</span></span>
          </div>
          <span className="rounded-full border border-white/70 bg-white/40 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-700 sm:text-xs">The daily discipline game</span>
        </header>
        <div className="grid flex-1 items-center gap-8 py-9 lg:grid-cols-[1.15fr_0.85fr] lg:gap-16 lg:py-16">
          <section className="max-w-2xl">
            <div className="mb-4 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.22em] text-teal-800"><span className="h-2 w-2 rounded-full bg-teal-600 ring-4 ring-teal-600/15" /> Make every day count</div>
            <h1 className="font-display text-[clamp(2.6rem,6vw,5.5rem)] font-black leading-[0.97] tracking-[-0.055em]">Build discipline.<br /><span className="text-teal-800">Make progress count.</span></h1>
            <p className="mt-5 max-w-lg text-base font-medium leading-relaxed text-slate-700 sm:text-lg">Turn everyday habits into measurable progress. Challenge a friend, climb the leaderboard, or beat your personal best. Every check-in counts.</p>
            <div className="relative mt-10 hidden max-w-lg lg:block" aria-label="Illustrative daily scorecard, not live scores">
              <div aria-hidden="true" className="absolute -inset-x-6 -inset-y-4 rounded-3xl border border-white/40 bg-white/10" />
              <div className="relative overflow-hidden rounded-2xl border border-white/80 bg-white/75 p-5 shadow-xl shadow-slate-800/10 backdrop-blur-md">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-slate-600"><Trophy className="h-4 w-4 text-amber-700" /> Daily scorecard</div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-600">Example</span>
                </div>
                <div className="mt-5 grid grid-cols-[1fr_auto_1fr] items-center gap-4 text-center">
                  <div><p className="text-xs font-semibold uppercase tracking-wider text-slate-600">Points earned</p><p className="font-display text-5xl font-black tabular-nums text-teal-800">84</p></div>
                  <span className="text-xs font-bold text-slate-500">/</span>
                  <div><p className="text-xs font-semibold uppercase tracking-wider text-slate-600">Daily goal</p><p className="font-display text-5xl font-black tabular-nums text-slate-700">100</p></div>
                </div>
                <div className="mt-4 flex h-2 gap-1 overflow-hidden rounded-full bg-slate-100" aria-hidden="true"><div className="w-[84%] rounded-l-full bg-teal-600" /><div className="flex-1 rounded-r-full bg-slate-400" /></div>
                <div className="mt-5 flex justify-between gap-2 border-t border-slate-200 pt-4 text-xs font-semibold text-slate-700"><span className="flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-teal-700" /> Read</span><span className="flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-teal-700" /> Workout</span><span className="flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-teal-700" /> Steps</span></div>
              </div>
            </div>
          </section>
          <section className="relative mx-auto w-full max-w-md lg:mx-0 lg:justify-self-end" aria-label="Account access">
            <div aria-hidden="true" className="pointer-events-none absolute -inset-4 -z-10 rotate-3 rounded-[2rem] border border-white/65 bg-white/20 shadow-xl shadow-slate-800/10" />
            <div className="relative w-full">
        <Card className="border-white/70 bg-card/95 shadow-2xl shadow-slate-900/15 backdrop-blur-xl rounded-2xl">
          {inviteCode && (
            <div className="mx-4 mt-4 rounded-xl bg-teal-50 px-4 py-3 text-sm text-teal-950">
              <p className="font-bold">You’ve been invited to play</p>
              <p>Sign up or sign in, then tap Join This League. Your code is <strong className="font-mono break-all">{inviteCode.toUpperCase()}</strong>.</p>
            </div>
          )}
          <Tabs defaultValue={inviteCode && !pendingEmail ? 'signup' : 'signin'} className="w-full">
            <TabsList className="grid w-full grid-cols-2 m-1 rounded-xl" style={{ width: 'calc(100% - 8px)' }}><TabsTrigger value="signin">Sign In</TabsTrigger><TabsTrigger value="signup">Sign Up</TabsTrigger></TabsList>
            <TabsContent value="signin">
              <CardHeader><CardTitle className="font-display">Welcome Back</CardTitle><CardDescription>Sign in to keep your progress going</CardDescription></CardHeader>
              <CardContent>
                <form onSubmit={handleSignIn} className="space-y-4">
                  <div className="space-y-2"><Label htmlFor="signin-email">Email</Label><Input id="signin-email" name="email" type="email" autoComplete="email" defaultValue={pendingEmail} placeholder="you@example.com" required /></div>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between"><Label htmlFor="signin-password">Password</Label><Button type="button" variant="link" className="px-0 h-auto text-xs text-muted-foreground" onClick={() => setMode('forgot')}>Forgot password?</Button></div>
                    <Input id="signin-password" name="password" type="password" autoComplete="current-password" placeholder="••••••••" required />
                  </div>
                  <Button type="submit" className="w-full" disabled={isLoading}>{isLoading ? 'Signing in...' : 'Sign In'}</Button>
                </form>
              </CardContent>
            </TabsContent>
            <TabsContent value="signup">
              <CardHeader><CardTitle className="font-display">Start your journey</CardTitle><CardDescription>Create your account and start scoring</CardDescription></CardHeader>
              <CardContent>
                <form onSubmit={handleSignUp} className="space-y-4">
                  <div className="space-y-2"><Label htmlFor="signup-name">Display Name</Label><Input id="signup-name" name="displayName" type="text" placeholder="Your name" required /></div>
                  <div className="space-y-2"><Label htmlFor="signup-email">Email</Label><Input id="signup-email" name="email" type="email" autoComplete="email" placeholder="you@example.com" required /></div>
                  <div className="space-y-2"><Label htmlFor="signup-password">Password</Label><Input id="signup-password" name="password" type="password" autoComplete="new-password" placeholder="••••••••" minLength={MIN_PASSWORD_LENGTH} required /><p className="text-xs text-muted-foreground">{PASSWORD_REQUIREMENTS}</p></div>
                  <Button type="submit" className="w-full" disabled={isLoading}>{isLoading ? 'Creating account...' : 'Create Account'}</Button>
                </form>
              </CardContent>
            </TabsContent>
          </Tabs>
        </Card>
            </div>
            <p className="mt-5 text-center text-xs font-medium text-slate-700">Your next win starts with showing up.</p><div className="mt-4 flex flex-wrap justify-center gap-2 text-[10px] font-semibold text-slate-700">{['Solo', 'Leaderboard', 'Head-to-head'].map(format => <span key={format} className="rounded-full border border-white/70 bg-white/40 px-3 py-1.5">{format}</span>)}</div>
          </section>
        </div>
        <footer className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3 border-t border-slate-500/20 pt-5 text-xs font-semibold text-slate-700 sm:justify-start sm:text-sm">
          <div className="flex items-center gap-2"><Zap className="h-4 w-4 text-teal-800" /> Daily Tasks</div>
          <div className="flex items-center gap-2"><Users className="h-4 w-4 text-teal-800" /> Play with friends</div>
          <div className="flex items-center gap-2"><Trophy className="h-4 w-4 text-amber-800" /> Track personal progress</div>
        </footer>
      </div>
    </main>
  );
}
