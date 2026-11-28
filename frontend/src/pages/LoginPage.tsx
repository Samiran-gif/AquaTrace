import { useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { Droplets } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { DisclaimerBanner, ErrorState, LoadingState } from "../components/ui/States";

export function LoginPage() {
  const { isAuthenticated, isLoading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<unknown>(null);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <LoadingState label="Checking active session..." />
      </div>
    );
  }

  const fromPath =
    (location.state as { from?: { pathname?: string; search?: string } } | null)?.from?.pathname
      ? `${(location.state as { from: { pathname: string; search?: string } }).from.pathname}${
          (location.state as { from: { pathname: string; search?: string } }).from.search ?? ""
        }`
      : "/";

  if (isAuthenticated) {
    return <Navigate to={fromPath} replace />;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(identifier.trim(), password);
      navigate(fromPath, { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-md space-y-4">
        <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-xs space-y-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-sky-700 text-white">
              <Droplets className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-semibold text-slate-900">AquaTrace Sign In</h1>
              <p className="text-xs text-slate-500">Municipal Water-Network Operations Console</p>
            </div>
          </div>

          {error !== null && <ErrorState error={error} />}

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Username or Email</span>
              <input
                type="text"
                required
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="operator@aquatrace.local"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Password</span>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </label>

            <button
              type="submit"
              disabled={submitting || !identifier.trim() || !password}
              className="w-full rounded-md bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50"
            >
              {submitting ? "Signing in..." : "Sign in"}
            </button>
          </form>
        </div>

        <DisclaimerBanner />
      </div>
    </div>
  );
}
