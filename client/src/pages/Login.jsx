import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { landingPath } from '../utils/portal';

export default function Login() {
  const [vendorCode, setVendorCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const account = await login(vendorCode, password);
      const target = params.get('returnTo');
      const internal = target?.startsWith('/') && !target.startsWith('//') && !target.includes('\\');
      navigate(internal && account.role !== 'superadmin' ? target : landingPath(account));
    } catch (err) {
      setError(err.response?.data?.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="signin-page min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="signin-brand mb-8">
          <span className="brand-mark">G</span><div><h1 className="text-xl font-bold text-gray-900">Genie Fit</h1><p className="text-gray-400 text-xs mt-1">Partner workspace</p></div>
        </div>

        <form onSubmit={handleSubmit} className="signin-form bg-white p-8 space-y-5">
          <h2 className="text-lg font-semibold text-gray-800">Sign in</h2>
          {error && (
            <div className="bg-red-50 text-red-600 text-sm px-4 py-3 rounded-lg">{error}</div>
          )}

          <div>
            <label htmlFor="loginCode" className="block text-sm font-medium text-gray-700 mb-1.5">Email / Vendor / Staff Code</label>
            <input
              type="text"
              id="loginCode"
              autoComplete="username"
              value={vendorCode}
              onChange={(e) => setVendorCode(e.target.value)}
              placeholder="Enter email or login code"
              required
              className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500 outline-none transition text-sm"
            />
          </div>

          <div>
            <label htmlFor="loginPassword" className="block text-sm font-medium text-gray-700 mb-1.5">Password</label>
            <input
              type="password"
              id="loginPassword"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              required
              className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500 outline-none transition text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-orange-500 hover:bg-orange-600 text-white font-medium py-2.5 rounded-lg transition disabled:opacity-50"
          >
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>
        <Link to="/member/login" className="mt-5 block text-center text-sm text-gray-600">Member sign in</Link>
      </div>
    </div>
  );
}
