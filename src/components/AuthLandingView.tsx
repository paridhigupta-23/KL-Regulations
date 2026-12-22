import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  GraduationCap,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import type { AuthStatusPayload, AuthUser } from '../types/platform';
import { apiJson } from '../utils/api';
import { Button, ErrorBanner, Input } from './ui/Primitives';

interface AuthLandingViewProps {
  onAuthenticated: (user: AuthUser, token: string) => void;
}

type AccessTab = 'student' | 'faculty';
type StudentMode = 'login' | 'register';

export const AuthLandingView: React.FC<AuthLandingViewProps> = ({ onAuthenticated }) => {
  const [authStatus, setAuthStatus] = useState<AuthStatusPayload | null>(null);
  const [accessTab, setAccessTab] = useState<AccessTab>('student');
  const [studentMode, setStudentMode] = useState<StudentMode>('login');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [department, setDepartment] = useState('Y25 B.Tech. AI & Data Science');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiJson<AuthStatusPayload>('/api/auth/status')
      .then((data) => setAuthStatus(data))
      .catch(() => {
        setAuthStatus({
          providerMode: 'demo',
          facultySetupRequired: false,
          facultyEnvConfigured: false,
          demoStudentEnabled: true,
          ssoConfigured: false,
          ssoProviderLabel: 'Institutional SSO (Not Configured)',
        });
      });
  }, []);

  const switchTab = (tab: AccessTab) => {
    setAccessTab(tab);
    setError(null);
    setPassword('');
  };

  const handleStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const endpoint =
        studentMode === 'register' ? '/api/auth/student/register' : '/api/auth/student/login';
      const body =
        studentMode === 'register'
          ? { name: name.trim(), email: email.trim(), password, department: department.trim() }
          : { email: email.trim(), password };
      const res = await apiJson<{ user: AuthUser; token: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  };

  const handleDemoStudent = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiJson<{ user: AuthUser; token: string }>('/api/auth/student/demo', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim().length >= 2 ? name.trim() : 'Demo Student' }),
      });
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start demo student session.');
    } finally {
      setBusy(false);
    }
  };

  const handleFacultySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const isSetup = Boolean(authStatus?.facultySetupRequired);
      const endpoint = isSetup ? '/api/auth/faculty/setup' : '/api/auth/faculty/login';
      const body = isSetup
        ? { name: name.trim(), email: email.trim(), password, department: department.trim() }
        : authStatus?.facultyEnvConfigured
        ? { email: email.trim() || undefined, password }
        : { email: email.trim(), password };

      const res = await apiJson<{ user: AuthUser; token: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Faculty authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const facultyIsSetup = Boolean(authStatus?.facultySetupRequired);
  const facultyUsesEnv = Boolean(authStatus?.facultyEnvConfigured);

  return (
    <div className="min-h-screen bg-[#111116] text-[#F4F0F1] grid grid-cols-1 lg:grid-cols-12 items-stretch">
      {/* Left Editorial Brand & Product Introduction */}
      <section className="order-2 lg:order-1 lg:col-span-6 xl:col-span-7 bg-[#17171F] border-t lg:border-t-0 lg:border-r border-[#34313B] px-6 sm:px-12 lg:px-16 py-8 lg:py-12 flex flex-col justify-between gap-10">
        {/* Clean Brand Wordmark */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="w-8 h-8 rounded-lg bg-[#282833] border border-[#34313B] inline-flex items-center justify-center text-[#C98F9D] font-mono text-[12px] font-semibold"
            >
              KC
            </span>
            <div className="leading-tight">
              <p className="text-[14px] font-semibold tracking-[0.06em] text-[#F4F0F1]">
                KLH COMPANION
              </p>
              <p className="text-[11.5px] text-[#A8A1AA]">Academic Intelligence Platform</p>
            </div>
          </div>
          <span className="hidden sm:inline text-[11.5px] font-mono text-[#7E7884] tabular-nums">
            KLH_Document.pdf · pp. 2–29
          </span>
        </div>

        {/* Hero Introduction */}
        <div className="max-w-[560px] space-y-6 my-auto">
          <p className="text-[12.5px] font-medium text-[#C98F9D]">
            Official Regulations Intelligence · Y25 B.Tech. AI &amp; Data Science
          </p>
          <h1 className="text-[clamp(2rem,3.6vw,3.1rem)] font-semibold tracking-[-0.03em] leading-[1.12] text-[#F4F0F1] text-balance">
            Every academic rule, answered from the source.
          </h1>
          <p className="text-[15.5px] text-[#A8A1AA] leading-[1.68] max-w-[52ch]">
            A dual-workspace platform built around the official KLH academic regulations handbook.
            Students explore policies and ask plain-English questions with verified page citations;
            faculty inspect live retrieval pipelines and audit every claim.
          </p>

          {/* Two Distinct Workspaces Summary */}
          <div className="pt-4 border-t border-[#34313B] grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="space-y-1.5">
              <p className="text-[13.5px] font-semibold text-[#F4F0F1] inline-flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-[#C98F9D]" aria-hidden="true" />
                <span>Your Academic Companion</span>
              </p>
              <p className="text-[13px] text-[#A8A1AA] leading-relaxed">
                Ask KLH AI with clickable PDF evidence, browse the Regulations Library, follow your
                Academic Journey, and save answers privately.
              </p>
            </div>
            <div className="space-y-1.5">
              <p className="text-[13.5px] font-semibold text-[#F4F0F1] inline-flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#C98F9D]" aria-hidden="true" />
                <span>Academic Intelligence &amp; Review</span>
              </p>
              <p className="text-[13px] text-[#A8A1AA] leading-relaxed">
                Faculty Command Centre with live 8-stage Retrieval Inspector, Claim Audit Desk,
                Evaluation Lab, and Knowledge Gap triage.
              </p>
            </div>
          </div>
        </div>

        {/* Quiet Provenance Footer */}
        <div className="pt-5 border-t border-[#34313B]/80 flex flex-wrap items-center justify-between gap-3 text-[12px] text-[#7E7884]">
          <span className="inline-flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-[#A8A1AA]" aria-hidden="true" />
            <span>Single authorised knowledge source · Hybrid RRF + Reranker</span>
          </span>
          <span className="font-mono text-[11.5px] tabular-nums">
            Auth Mode: Development / Demo
          </span>
        </div>
      </section>

      {/* Right Split Access Form */}
      <section className="order-1 lg:order-2 lg:col-span-6 xl:col-span-5 px-6 sm:px-12 py-8 lg:py-12 flex flex-col justify-center">
        <div className="w-full max-w-[420px] mx-auto space-y-6">
          <div className="flex lg:hidden items-center justify-between pb-4 border-b border-[#34313B]">
            <div className="flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="w-7 h-7 rounded-lg bg-[#282833] border border-[#34313B] inline-flex items-center justify-center text-[#C98F9D] font-mono text-[11px] font-semibold"
              >
                KC
              </span>
              <span className="text-[13px] font-semibold tracking-[0.06em] text-[#F4F0F1]">
                KLH COMPANION
              </span>
            </div>
            <span className="text-[11px] font-mono text-[#7E7884]">Dev / Demo</span>
          </div>
          <div className="space-y-1.5">
            <h2 className="text-[24px] font-semibold tracking-[-0.02em] text-[#F4F0F1]">
              Sign in to continue
            </h2>
            <p className="text-[13.5px] text-[#A8A1AA]">
              Choose your role. Server-side authorization enforces strict access separation between
              student and faculty portals.
            </p>
          </div>

          {/* Role Access Selector */}
          <div
            role="tablist"
            aria-label="Access role"
            className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#17171F] border border-[#34313B]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={accessTab === 'student'}
              onClick={() => switchTab('student')}
              className={`h-10 rounded-md text-[13px] font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                accessTab === 'student'
                  ? 'bg-[#282833] text-[#F4F0F1]'
                  : 'text-[#A8A1AA] hover:text-[#F4F0F1]'
              }`}
            >
              <GraduationCap className="w-4 h-4 text-[#C98F9D]" aria-hidden="true" />
              <span>Student Access</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={accessTab === 'faculty'}
              onClick={() => switchTab('faculty')}
              className={`h-10 rounded-md text-[13px] font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                accessTab === 'faculty'
                  ? 'bg-[#282833] text-[#F4F0F1]'
                  : 'text-[#A8A1AA] hover:text-[#F4F0F1]'
              }`}
            >
              <Lock className="w-4 h-4 text-[#C98F9D]" aria-hidden="true" />
              <span>Faculty Access</span>
            </button>
          </div>

          {error && <ErrorBanner message={error} />}

          {/* STUDENT ACCESS PANEL */}
          {accessTab === 'student' && (
            <div className="bg-[#20202A] border border-[#34313B] rounded-xl p-6 space-y-5">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#34313B]">
                <div>
                  <h3 className="text-[14.5px] font-semibold text-[#F4F0F1]">
                    {studentMode === 'login' ? 'Student sign in' : 'Create student account'}
                  </h3>
                  <p className="text-[12px] text-[#7E7884] mt-0.5">
                    Always issues a student-scoped session
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setStudentMode((m) => (m === 'login' ? 'register' : 'login'));
                    setError(null);
                  }}
                  className="text-[12.5px] font-medium text-[#C98F9D] hover:text-[#D9A6B1] whitespace-nowrap cursor-pointer"
                >
                  {studentMode === 'login' ? 'Register' : 'Have an account?'}
                </button>
              </div>

              <form onSubmit={handleStudentSubmit} className="space-y-4">
                {studentMode === 'register' && (
                  <div className="space-y-1.5">
                    <label htmlFor="student-name" className="block text-[12.5px] text-[#A8A1AA]">
                      Full name
                    </label>
                    <Input
                      id="student-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Ananya Rao"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="student-email" className="block text-[12.5px] text-[#A8A1AA]">
                    Email address
                  </label>
                  <Input
                    id="student-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="student@klh.edu.in"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="student-password" className="block text-[12.5px] text-[#A8A1AA]">
                    Password
                  </label>
                  <Input
                    id="student-password"
                    type="password"
                    required
                    minLength={studentMode === 'register' ? 6 : 1}
                    autoComplete={studentMode === 'register' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                  />
                </div>

                {studentMode === 'register' && (
                  <div className="space-y-1.5">
                    <label htmlFor="student-dept" className="block text-[12.5px] text-[#A8A1AA]">
                      Program
                    </label>
                    <Input
                      id="student-dept"
                      type="text"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                    />
                  </div>
                )}

                <Button type="submit" variant="primary" className="w-full" disabled={busy}>
                  <span>
                    {busy
                      ? 'Authenticating…'
                      : studentMode === 'register'
                      ? 'Create Student Account'
                      : 'Sign in as Student'}
                  </span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Button>
              </form>

              <div className="pt-4 border-t border-[#34313B] space-y-2.5">
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full"
                  disabled={busy}
                  onClick={handleDemoStudent}
                >
                  <span>Continue as Demo Student</span>
                </Button>
                <p className="text-[11.5px] text-[#7E7884] text-center leading-relaxed">
                  Development / Demo Auth Mode. Demo sessions can only access student views and are
                  blocked from all faculty APIs.
                </p>
              </div>
            </div>
          )}

          {/* FACULTY ACCESS PANEL */}
          {accessTab === 'faculty' && (
            <div className="bg-[#20202A] border border-[#34313B] rounded-xl p-6 space-y-5">
              <div className="pb-3 border-b border-[#34313B] space-y-1">
                <h3 className="text-[14.5px] font-semibold text-[#F4F0F1]">
                  {facultyIsSetup
                    ? 'First-run faculty account setup'
                    : facultyUsesEnv
                    ? 'Faculty passcode sign in'
                    : 'Faculty reviewer sign in'}
                </h3>
                <p className="text-[12.5px] text-[#A8A1AA] leading-relaxed">
                  {facultyIsSetup
                    ? 'No faculty account exists yet. Claim this one-time administrator account (scrypt-hashed, locked after setup).'
                    : facultyUsesEnv
                    ? 'Verified on the server against the configured FACULTY_PASSCODE environment secret.'
                    : 'Requires verified faculty credentials. Selecting this tab alone grants no access.'}
                </p>
              </div>

              <form onSubmit={handleFacultySubmit} className="space-y-4">
                {facultyIsSetup && (
                  <div className="space-y-1.5">
                    <label htmlFor="faculty-name" className="block text-[12.5px] text-[#A8A1AA]">
                      Full name
                    </label>
                    <Input
                      id="faculty-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Dr. Ramesh Kumar"
                    />
                  </div>
                )}

                {(!facultyUsesEnv || facultyIsSetup) && (
                  <div className="space-y-1.5">
                    <label htmlFor="faculty-email" className="block text-[12.5px] text-[#A8A1AA]">
                      Faculty email
                    </label>
                    <Input
                      id="faculty-email"
                      type="email"
                      required={!facultyUsesEnv}
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="faculty@klh.edu.in"
                    />
                  </div>
                )}

                {facultyUsesEnv && !facultyIsSetup && (
                  <div className="space-y-1.5">
                    <label htmlFor="faculty-opt-email" className="block text-[12.5px] text-[#A8A1AA]">
                      Reviewer email (optional audit label)
                    </label>
                    <Input
                      id="faculty-opt-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="reviewer@klh.edu.in"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="faculty-password" className="block text-[12.5px] text-[#A8A1AA]">
                    {facultyUsesEnv && !facultyIsSetup ? 'Faculty passcode' : 'Password'}
                  </label>
                  <Input
                    id="faculty-password"
                    type="password"
                    required
                    minLength={facultyIsSetup ? 8 : 1}
                    autoComplete={facultyIsSetup ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={facultyIsSetup ? 'At least 8 characters' : '••••••••'}
                  />
                </div>

                {facultyIsSetup && (
                  <div className="space-y-1.5">
                    <label htmlFor="faculty-dept" className="block text-[12.5px] text-[#A8A1AA]">
                      Department
                    </label>
                    <Input
                      id="faculty-dept"
                      type="text"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                    />
                  </div>
                )}

                <Button type="submit" variant="primary" className="w-full" disabled={busy}>
                  <span>
                    {busy
                      ? 'Verifying credentials…'
                      : facultyIsSetup
                      ? 'Claim Faculty Account'
                      : 'Sign in to Faculty Console'}
                  </span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Button>
              </form>

              <p className="text-[11.5px] text-[#7E7884] pt-3 border-t border-[#34313B] leading-relaxed">
                Private student conversations are excluded from faculty review. Signed session
                tokens are kept strictly in browser memory.
              </p>
            </div>
          )}

          {/* Institutional SSO Honesty Note */}
          <div className="flex items-center justify-between gap-3 text-[11.5px] text-[#7E7884]">
            <span>Institutional SSO (OIDC / SAML)</span>
            <span className="font-mono">Not configured</span>
          </div>
        </div>
      </section>
    </div>
  );
};
