import React, { useState, useContext } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import axios from 'axios';
import { API_BASE_URL } from '../config/api';
import { AuthContext } from '../contexts/AuthContext';

const InviteAccept = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useContext(AuthContext);
  const token = searchParams.get('token') || '';

  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);

  const handleAction = async (action) => {
    if (!token) {
      setError('Invalid or missing invitation token.');
      return;
    }
    setIsProcessing(true);
    setError('');
    try {
      const headers = user?.token ? { Authorization: `Bearer ${user.token}` } : {};
      const res = await axios.post(`${API_BASE_URL}/api/invitations/${token}/${action}`, {}, { headers });
      if (action === 'accept' && res.data.roomId) {
        navigate(`/room/${res.data.roomId}`);
      } else {
        setStatus('Invitation declined.');
      }
    } catch (err) {
      setError(err.response?.data?.message || `Failed to ${action} invitation`);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="flex justify-center items-center min-h-screen w-full bg-[#09090B] text-white px-4">
      <div className="w-full max-w-md p-8 rounded-2xl bg-[#111115] border border-white/10 shadow-2xl text-center space-y-5">
        <h1 className="text-2xl font-bold">Room Invitation</h1>
        <p className="text-sm text-[#A1A1AA]">
          You have been invited to collaborate in a CodeCollab 3D workspace.
        </p>

        {error && (
          <div className="p-3 rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/25 text-[#FCA5A5] text-xs">
            {error}
          </div>
        )}
        {status && (
          <div className="p-3 rounded-xl bg-[#22C55E]/10 border border-[#22C55E]/25 text-[#86EFAC] text-xs">
            {status}
          </div>
        )}

        <div className="flex gap-3 justify-center pt-2">
          <button
            type="button"
            disabled={isProcessing}
            onClick={() => handleAction('accept')}
            className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#3B82F6] to-[#8B5CF6] disabled:opacity-60 cursor-pointer"
          >
            {isProcessing ? 'Processing...' : 'Accept Invitation'}
          </button>
          <button
            type="button"
            disabled={isProcessing}
            onClick={() => handleAction('decline')}
            className="px-5 py-2.5 rounded-xl text-sm font-semibold text-[#A1A1AA] bg-[#18181D] border border-white/10 cursor-pointer"
          >
            Decline
          </button>
        </div>

        <div className="text-xs pt-2">
          <Link to="/" className="text-[#8B5CF6] hover:underline">
            Back to Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
};

export default InviteAccept;
