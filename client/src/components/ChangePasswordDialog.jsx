import { useState } from 'react';
import { HiOutlineX, HiOutlineCheck } from 'react-icons/hi';
import api from '../api/axios';
import { Field, inputClass, primaryClass, ErrorNotice } from './MemberUI';

export default function ChangePasswordDialog({ onClose }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const submit = async (event) => {
    event.preventDefault(); setError(''); setSaving(true);
    try {
      const { data } = await api.post('/auth/password', { currentPassword, newPassword });
      localStorage.setItem('token', data.token); onClose();
    } catch (error) { setError(error.response?.data?.message || 'Unable to change password.'); }
    finally { setSaving(false); }
  };
  return <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4"><section role="dialog" aria-modal="true" aria-labelledby="password-title" className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl">
    <header className="mb-5 flex items-center justify-between"><h2 id="password-title" className="text-lg font-semibold">Change Password</h2><button onClick={onClose} title="Close" aria-label="Close password dialog" className="p-2"><HiOutlineX /></button></header>
    <form onSubmit={submit} className="space-y-4"><ErrorNotice message={error} />
      <Field label="Current Password"><input type="password" autoComplete="current-password" required value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} className={inputClass} /></Field>
      <Field label="New Password"><input type="password" autoComplete="new-password" minLength={10} maxLength={64} required value={newPassword} onChange={(event) => setNewPassword(event.target.value)} className={inputClass} /></Field>
      <button disabled={saving} className={primaryClass}><HiOutlineCheck />{saving ? 'Saving...' : 'Update Password'}</button>
    </form>
  </section></div>;
}
