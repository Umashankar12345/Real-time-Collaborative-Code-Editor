import React, { useState } from 'react';
import { useSearchParams, Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { API_BASE_URL } from '../config/api';

const ResetPassword = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get('token') || '';
  const email = searchParams.get('email') || '';

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!token || !email) {
      setError('Invalid or missing password reset link.');
      return;
    }
    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await axios.post(`${API_BASE_URL}/api/auth/reset-password`, {
        email,
        token,
        newPassword,
      });
      setSuccess(res.data.message || 'Password has been reset successfully.');
      setTimeout(() => navigate('/login'), 1500);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to reset password.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex justify-center items-center min-h-screen w-full bg-gradient-to-br from-[#0B0F19] via-[#1A0B2E] to-[#0F172A] px-4">
      <div className="w-full max-w-[440px] p-10 rounded-2xl bg-[#13111C]/80 backdrop-blur-2xl border border-[#8B5CF6]/30 shadow-[0_0_40px_rgba(139,92,246,0.15)]">
        <div className="text-center mb-8">
          <h1 className="text-white text-2xl font-bold tracking-tight">Reset Password</h1>
          <p className="text-[#A1A1AA] text-sm mt-2">
            {email ? `Enter a new password for ${email}` : 'Enter your new password'}
          </p>
        </div>

        {error && (
          <div className="text-[#FF4D8D] bg-[#FF4D8D]/10 p-4 rounded-xl mb-6 text-center text-sm font-medium border border-[#FF4D8D]/20">
            {error}
          </div>
        )}

        {success && (
          <div className="text-[#22C55E] bg-[#22C55E]/10 p-4 rounded-xl mb-6 text-center text-sm font-medium border border-[#22C55E]/20">
            {success}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label className="block text-[#E4E4E7] text-sm font-medium mb-2">New Password</label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-4 py-3.5 bg-[#09090B]/60 border border-[#3F3F46]/50 rounded-xl text-white text-[0.95rem] outline-none focus:border-[#00F5FF]"
              placeholder="••••••••"
              required
            />
          </div>

          <div>
            <label className="block text-[#E4E4E7] text-sm font-medium mb-2">Confirm New Password</label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full px-4 py-3.5 bg-[#09090B]/60 border border-[#3F3F46]/50 rounded-xl text-white text-[0.95rem] outline-none focus:border-[#00F5FF]"
              placeholder="••••••••"
              required
            />
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-3.5 bg-gradient-to-r from-[#00A8FF] to-[#8B5CF6] text-white rounded-xl text-base font-semibold disabled:opacity-70"
          >
            {isSubmitting ? 'Resetting...' : 'Reset Password'}
          </button>
        </form>

        <div className="text-center mt-6 text-sm">
          <Link to="/login" className="text-[#00F5FF] hover:text-[#00A8FF]">
            Back to Sign In
          </Link>
        </div>
      </div>
    </div>
  );
};

export default ResetPassword;
