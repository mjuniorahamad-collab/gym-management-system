import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Building2, Dumbbell, KeyRound, Mail, ShieldCheck, User } from 'lucide-react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { staggerContainer, useMotionVariants } from '@/motion/presets'
import { gymOnboardingSchema, loginSchema, signupSchema } from '@/schemas/validationSchemas'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { useSettings } from '@/context/SettingsContext'
import { provisionOwnerGym } from '@/services/onboarding'
import { FormField } from '@/components/ui/FormField'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'
import { ThemeToggle } from '@/components/layout/ThemeToggle'

const MODE_SIGNIN = 'signin'
const MODE_SIGNUP = 'signup'

/**
 * Map an authentication failure to a stable user-facing message. Raw
 * Firebase error codes/messages are logged by the caller for debugging but
 * never rendered, so no implementation detail reaches the UI.
 */
function friendlyAuthMessage(e) {
  const code = typeof e?.code === 'string' ? e.code : ''
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password.'
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.'
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact support.'
    case 'auth/network-request-failed':
      return "Can't reach the server. Check your internet connection and try again."
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.'
    case 'auth/weak-password':
      return 'Password is too weak — use at least 6 characters.'
    case 'auth/invalid-email':
      return "That email address isn't valid."
    case 'auth/operation-not-allowed':
    case 'auth/configuration-not-found':
    case 'auth/internal-error':
      return 'Sign-in is temporarily unavailable. Please try again later.'
    default:
      break
  }
  if (typeof e?.message === 'string' && e.message.includes('Firebase is not configured')) {
    return 'Sign-in is temporarily unavailable. Please try again later.'
  }
  return 'Something went wrong. Please try again.'
}

export default function Login() {
  const {
    user,
    profile,
    loading,
    isConfigured,
    pendingOnboarding,
    inviteRequired,
    error: profileError,
    signIn,
    signUp,
    signOut,
    completeOnboarding,
    demoSignIn,
  } = useAuth()
  const { fadeUp } = useMotionVariants()
  const { settings } = useSettings()
  const toast = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const [mode, setMode] = useState(MODE_SIGNIN)
  const [submitting, setSubmitting] = useState(false)
  const [authError, setAuthError] = useState(null)
  const [onboardingError, setOnboardingError] = useState(null)

  const loginForm = useForm({ resolver: zodResolver(loginSchema) })
  const signupForm = useForm({ resolver: zodResolver(signupSchema) })
  const onboardingForm = useForm({ resolver: zodResolver(gymOnboardingSchema) })

  useEffect(() => {
    // Only auto-navigate once the user is BOUND to a gym. A brand-new owner
    // (no gym yet) stays on this screen to complete onboarding. Requiring a
    // bound profile is deliberate: if bootstrap ever fails without resolving
    // a profile, the user must not be dropped into a data-less dashboard.
    if (!loading && user && !pendingOnboarding && profile?.gymId) {
      navigate(location.state?.from || '/', { replace: true })
    }
  }, [loading, user, pendingOnboarding, profile, navigate, location.state])

  if (loading) return null

  // Signed in, but with no profile, no gym and no invitation. Creating a gym
  // creates a tenant, so this account has no path forward until the app owner
  // invites its email. Nothing was written; the rules would refuse it anyway.
  if (inviteRequired) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center px-4 py-8">
        <div className="absolute right-4 top-4">
          <ThemeToggle />
        </div>
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300">
            <ShieldCheck size={24} />
          </div>
          <h1 className="mt-4 text-xl font-bold text-slate-900 dark:text-slate-100">
            Access is invite-only
          </h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            You are signed in as{' '}
            <span className="font-medium text-slate-700 dark:text-slate-200">{user?.email}</span>.
            Creating a gym needs an invitation from whoever runs this app, so this account cannot
            set one up yet. Nothing has been created or changed.
          </p>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            Ask them to invite this exact email address, then sign in again.
          </p>
          <Button variant="outline" className="mt-5 w-full" onClick={() => signOut()}>
            Sign out
          </Button>
        </div>
      </div>
    )
  }

  if (user && !pendingOnboarding && profile?.gymId)
    return <Navigate to={location.state?.from || '/'} replace />

  const handleSignIn = async (values) => {
    setSubmitting(true)
    setAuthError(null)
    try {
      await signIn(values.email, values.password)
      // Redirect happens via the effect above (after profile bootstrap binds).
    } catch (e) {
      // Never swallow an auth failure: log the raw error for debugging and
      // surface a stable, user-friendly message in the inline banner.
      console.warn('[Login] sign-in failed', e)
      setAuthError(friendlyAuthMessage(e))
    } finally {
      setSubmitting(false)
    }
  }

  const handleSignUp = async (values) => {
    setSubmitting(true)
    setAuthError(null)
    try {
      await signUp(values.name, values.email, values.password)
      // After sign-up the user is unbound → pendingOnboarding becomes true and
      // the onboarding step is shown automatically.
    } catch (e) {
      console.warn('[Login] sign-up failed', e)
      setAuthError(friendlyAuthMessage(e))
    } finally {
      setSubmitting(false)
    }
  }

  const handleOnboarding = async (values) => {
    setSubmitting(true)
    setOnboardingError(null)
    try {
      const gymId = await provisionOwnerGym({
        name: values.gymName,
        tagline: values.tagline || '',
        receiptPrefix: values.receiptPrefix,
      })
      await completeOnboarding(gymId)
      toast.success('Your gym is ready!')
    } catch (e) {
      setOnboardingError(e.message || 'Could not create your gym')
      toast.error(e.message || 'Could not create your gym')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDemo = async () => {
    setSubmitting(true)
    setAuthError(null)
    try {
      await demoSignIn()
    } catch (e) {
      console.warn('[Login] demo sign-in failed', e)
      setAuthError(friendlyAuthMessage(e))
    } finally {
      setSubmitting(false)
    }
  }

  // Onboarding step — renders instead of the auth forms while an unbound owner
  // creates their own gym for the first time.
  if (pendingOnboarding) {
    return (
      <div className="flex min-h-[100dvh]">
        <div className="relative hidden flex-1 items-center justify-center overflow-hidden bg-[linear-gradient(145deg,#111032_0%,#312e81_48%,#064e3b_100%)] p-12 lg:flex">
          <div className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-indigo-400/25 blur-3xl" />
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.05)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.05)_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(80%_80%_at_50%_40%,#000_10%,transparent_75%)]" />
        <div className="pointer-events-none absolute -bottom-28 -right-20 h-96 w-96 rounded-full bg-emerald-400/20 blur-3xl" />
          <div className="relative max-w-md text-white">
            <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/15 backdrop-blur">
              <Building2 size={28} />
            </div>
            <h1 className="font-display text-5xl font-extrabold leading-[1.05] tracking-tight">Welcome aboard</h1>
            <p className="mt-3 text-lg text-white/85">
              Set up your gym in minutes. Members, payments, classes and analytics — all in one place,
              scoped securely to your own tenant.
            </p>
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center bg-white/80 px-4 py-8 backdrop-blur-xl dark:bg-slate-950/70 sm:p-6">
          <div className="absolute right-4 top-4">
            <ThemeToggle />
          </div>
          <div className="w-full max-w-sm">
            <div className="mb-8 flex items-center gap-3 lg:hidden">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-500 text-white shadow-glow ring-1 ring-inset ring-white/20">
                <Building2 size={22} />
              </div>
              <div>
                <p className="font-bold">Gym Management System</p>
                <p className="text-xs text-slate-400">Create your gym</p>
              </div>
            </div>

            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Create your gym</h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              You don&rsquo;t have a gym yet. Give it a name to provision your Owner account and get started.
            </p>

            {!isConfigured && (
              <div className="mt-5 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                <p className="font-semibold">Firebase is not configured.</p>
                <p className="mt-1">
                  Copy <code className="rounded bg-amber-100 px-1 dark:bg-amber-500/20">.env.example</code>{' '}
                  to <code className="rounded bg-amber-100 px-1 dark:bg-amber-500/20">.env</code> and add
                  your Firebase keys, then restart the dev server.
                </p>
              </div>
            )}

            {onboardingError && (
              <div className="mt-5 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                {onboardingError}
              </div>
            )}

            <form onSubmit={onboardingForm.handleSubmit(handleOnboarding)} className="mt-6 space-y-4" noValidate>
              <FormField label="Gym name" error={onboardingForm.formState.errors.gymName?.message} required>
                <div className="relative">
                  <Building2 size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input
                    placeholder="e.g. Powerhouse Gym"
                    className="pl-9"
                    error={onboardingForm.formState.errors.gymName}
                    {...onboardingForm.register('gymName')}
                  />
                </div>
              </FormField>

              <FormField
                label="Receipt prefix"
                hint="1-8 letters or digits, e.g. CRY or 001. Printed on every receipt and cannot be changed later."
                error={onboardingForm.formState.errors.receiptPrefix?.message}
                required
              >
                <Input
                  placeholder="e.g. CRY"
                  maxLength={8}
                  error={onboardingForm.formState.errors.receiptPrefix}
                  {...onboardingForm.register('receiptPrefix')}
                />
              </FormField>

              <FormField label="Tagline (optional)" error={onboardingForm.formState.errors.tagline?.message}>
                <Input
                  placeholder="A short tagline for your gym"
                  error={onboardingForm.formState.errors.tagline}
                  {...onboardingForm.register('tagline')}
                />
              </FormField>

              <Button type="submit" loading={submitting} className="w-full" size="lg">
                Create my gym
              </Button>
            </form>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-[100dvh]">
      {/* Brand panel */}
      <div className="relative hidden flex-1 items-center justify-center overflow-hidden bg-[linear-gradient(145deg,#111032_0%,#312e81_48%,#064e3b_100%)] p-12 lg:flex">
        <div className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-indigo-400/25 blur-3xl" />
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.05)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.05)_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(80%_80%_at_50%_40%,#000_10%,transparent_75%)]" />
        <div className="pointer-events-none absolute -bottom-28 -right-20 h-96 w-96 rounded-full bg-emerald-400/20 blur-3xl" />
        <motion.div
          initial="hidden"
          animate="show"
          variants={staggerContainer(0.08, 0.1)}
          className="relative max-w-md text-white"
        >
          <motion.div
            variants={fadeUp}
            className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/15 backdrop-blur"
          >
            <Dumbbell size={28} />
          </motion.div>
          <motion.h1
            variants={fadeUp}
            className="font-display text-5xl font-extrabold leading-[1.05] tracking-tight"
          >
            Gym Management System
          </motion.h1>
          <motion.p variants={fadeUp} className="mt-3 text-lg text-white/85">
            {settings.gymName || 'Your gym'}
            {settings.tagline ? ` · ${settings.tagline}` : ''}
          </motion.p>
          <motion.ul variants={fadeUp} className="mt-10 space-y-2.5 text-sm text-white/90">
            <li className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-4 py-3 backdrop-blur">
              <ShieldCheck size={18} className="shrink-0" /> Role-based, secure access for your whole team
            </li>
            <li className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-4 py-3 backdrop-blur">
              <KeyRound size={18} className="shrink-0" /> Members, payments, classes and analytics in one place
            </li>
          </motion.ul>
        </motion.div>
      </div>

      {/* Form panel */}
      <div className="flex flex-1 items-center justify-center bg-white/80 px-4 py-8 backdrop-blur-xl dark:bg-slate-950/70 sm:p-6">
        <div className="absolute right-4 top-4">
          <ThemeToggle />
        </div>
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-500 text-white shadow-glow ring-1 ring-inset ring-white/20">
              <Dumbbell size={22} />
            </div>
            <div>
              <p className="font-bold">Gym Management System</p>
              <p className="text-xs text-slate-400">{settings.gymName}</p>
            </div>
          </div>

          {/* Sign in / Create account toggle */}
          <div className="mb-6 grid grid-cols-2 gap-1 rounded-xl border border-slate-200/80 bg-white/70 p-1 shadow-sm backdrop-blur dark:border-white/10 dark:bg-white/5">
            <button
              type="button"
              onClick={() => {
                setMode(MODE_SIGNIN)
                setAuthError(null)
              }}
              className={`flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition ${
                mode === MODE_SIGNIN
                  ? 'bg-slate-900 text-white shadow-sm dark:bg-white dark:text-slate-900'
                  : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <KeyRound size={15} /> Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode(MODE_SIGNUP)
                setAuthError(null)
              }}
              className={`flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition ${
                mode === MODE_SIGNUP
                  ? 'bg-slate-900 text-white shadow-sm dark:bg-white dark:text-slate-900'
                  : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <User size={15} /> Create account
            </button>
          </div>

          {mode === MODE_SIGNIN ? (
            <>
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Welcome back</h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Sign in to manage your gym.</p>

              {!isConfigured && (
                <div className="mt-5 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                  <p className="font-semibold">Firebase is not configured.</p>
                  <p className="mt-1">
                    Copy <code className="rounded bg-amber-100 px-1 dark:bg-amber-500/20">.env.example</code>{' '}
                    to <code className="rounded bg-amber-100 px-1 dark:bg-amber-500/20">.env</code> and add
                    your Firebase keys, then restart the dev server.
                  </p>
                </div>
              )}

              {authError && (
                <div className="mt-5 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                  {authError}
                </div>
              )}

              {/* A signed-in user whose profile/gym could not be loaded. This
                  is a failure, NOT a cue to offer onboarding: creating a gym
                  here would fabricate a second tenant and orphan the real one.
                  Show the real error and give the user a way out. */}
              {user && profileError && (
                <div className="mt-5 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                  <p className="font-semibold">Your account could not be loaded.</p>
                  <p className="mt-1">{profileError}</p>
                  <button
                    type="button"
                    onClick={() => signOut()}
                    className="mt-3 font-semibold underline underline-offset-2"
                  >
                    Sign out and try again
                  </button>
                </div>
              )}

              <form onSubmit={loginForm.handleSubmit(handleSignIn)} className="mt-6 space-y-4" noValidate>
                <FormField label="Email" error={loginForm.formState.errors.email?.message}>
                  <div className="relative">
                    <Mail size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <Input
                      type="email"
                      autoComplete="email"
                      placeholder="you@himalye.com"
                      className="pl-9"
                      error={loginForm.formState.errors.email}
                      {...loginForm.register('email')}
                    />
                  </div>
                </FormField>

                <FormField label="Password" error={loginForm.formState.errors.password?.message}>
                  <div className="relative">
                    <KeyRound size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <Input
                      type="password"
                      autoComplete="current-password"
                      placeholder="••••••••"
                      className="pl-9"
                      error={loginForm.formState.errors.password}
                      {...loginForm.register('password')}
                    />
                  </div>
                </FormField>

                <Button type="submit" loading={submitting || loading} className="w-full" size="lg">
                  Sign in
                </Button>
              </form>
            </>
          ) : (
            <>
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Create an account</h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Only an invited email can create a new gym. Use the address the app owner invited,
                then set up your gym right after.
              </p>

              {!isConfigured && (
                <div className="mt-5 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                  <p className="font-semibold">Firebase is not configured.</p>
                  <p className="mt-1">
                    Copy <code className="rounded bg-amber-100 px-1 dark:bg-amber-500/20">.env.example</code>{' '}
                    to <code className="rounded bg-amber-100 px-1 dark:bg-amber-500/20">.env</code> and add
                    your Firebase keys, then restart the dev server.
                  </p>
                </div>
              )}

              {authError && (
                <div className="mt-5 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                  {authError}
                </div>
              )}

              <form onSubmit={signupForm.handleSubmit(handleSignUp)} className="mt-6 space-y-4" noValidate>
                <FormField label="Your name" error={signupForm.formState.errors.name?.message} required>
                  <div className="relative">
                    <User size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <Input
                      autoComplete="name"
                      placeholder="Jane Owner"
                      className="pl-9"
                      error={signupForm.formState.errors.name}
                      {...signupForm.register('name')}
                    />
                  </div>
                </FormField>

                <FormField label="Email" error={signupForm.formState.errors.email?.message} required>
                  <div className="relative">
                    <Mail size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <Input
                      type="email"
                      autoComplete="email"
                      placeholder="you@himalye.com"
                      className="pl-9"
                      error={signupForm.formState.errors.email}
                      {...signupForm.register('email')}
                    />
                  </div>
                </FormField>

                <FormField label="Password" error={signupForm.formState.errors.password?.message} required>
                  <div className="relative">
                    <KeyRound size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <Input
                      type="password"
                      autoComplete="new-password"
                      placeholder="At least 6 characters"
                      className="pl-9"
                      error={signupForm.formState.errors.password}
                      {...signupForm.register('password')}
                    />
                  </div>
                </FormField>

                <FormField label="Confirm password" error={signupForm.formState.errors.confirmPassword?.message} required>
                  <div className="relative">
                    <KeyRound size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <Input
                      type="password"
                      autoComplete="new-password"
                      placeholder="Re-enter your password"
                      className="pl-9"
                      error={signupForm.formState.errors.confirmPassword}
                      {...signupForm.register('confirmPassword')}
                    />
                  </div>
                </FormField>

                <Button type="submit" loading={submitting} className="w-full" size="lg">
                  Create account
                </Button>
              </form>
            </>
          )}

          {!isConfigured && (
            <div className="mt-4">
              <div className="relative my-4 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                <span className="text-xs text-slate-400">or</span>
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              </div>
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={handleDemo}
                loading={submitting}
              >
                Explore demo mode
              </Button>
            </div>
          )}

          <p className="mt-6 text-center text-xs text-slate-400">
            {mode === MODE_SIGNIN
              ? 'New here? Creating a gym needs an invitation from the app owner.'
              : 'Already have an account? Use the Sign in tab above.'}
          </p>
        </div>
      </div>
    </div>
  )
}
