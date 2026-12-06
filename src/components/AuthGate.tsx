import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck, UserCheck } from 'lucide-react';
import { api, type AuthStatusResponse } from '../lib/api.ts';
import { ROLE_LABELS } from '../shared/scoring.ts';
import type { UserPublic } from '../shared/types.ts';

const BANNER_IMG = '/src/assets/images/school_courtyard_banner_1796547624150.jpg';
const EMBLEM_IMG = '/src/assets/images/pioneer_emblem_crest_1796547628100.jpg';

interface AuthGateProps {
  authStatus: AuthStatusResponse;
  pendingPasswordChangeUser: UserPublic | null;
  onAuthSuccess: (token: string, user: UserPublic) => void;
  onRefreshStatus: () => Promise<void>;
  onLogout: () => void;
}

export function AuthGate({
  authStatus,
  pendingPasswordChangeUser,
  onAuthSuccess,
  onRefreshStatus,
  onLogout,
}: AuthGateProps) {
  const [bannerError, setBannerError] = useState(false);
  const [emblemError, setEmblemError] = useState(false);

  // Bootstrap form state
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirm, setAdminConfirm] = useState('');
  const [staffTempPassword, setStaffTempPassword] = useState('');

  // Login form state
  const [username, setUsername] = useState('tpt_phuochiep');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  // Mandatory first-login change password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (adminPassword.length < 8) {
      setError('Mật khẩu Tổng phụ trách cần tối thiểu 8 ký tự.');
      return;
    }
    if (adminPassword !== adminConfirm) {
      setError('Xác nhận mật khẩu Tổng phụ trách chưa khớp.');
      return;
    }
    if (staffTempPassword && staffTempPassword.length < 6) {
      setError('Mật khẩu tạm cấp cho Đội Cờ đỏ / GVCN cần tối thiểu 6 ký tự (hoặc để trống để cấp sau).');
      return;
    }
    setLoading(true);
    try {
      const res = await api.bootstrapAdmin({
        adminPassword,
        staffTempPassword: staffTempPassword || undefined,
      });
      await onRefreshStatus();
      onAuthSuccess(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể kích hoạt hệ thống.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.login({ username, password });
      setCurrentPassword(password);
      onAuthSuccess(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng nhập không thành công.');
    } finally {
      setLoading(false);
    }
  };

  const handleFirstPasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPassword.length < 8) {
      setError('Mật khẩu mới cần tối thiểu 8 ký tự.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('Xác nhận mật khẩu mới chưa khớp.');
      return;
    }
    if (newPassword === currentPassword) {
      setError('Mật khẩu mới phải khác mật khẩu tạm ban đầu.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.changePassword({ currentPassword, newPassword });
      onAuthSuccess(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật mật khẩu mới.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] grid grid-cols-1 lg:grid-cols-12 items-stretch">
      {/* Left Visual Column */}
      <div className="relative hidden lg:flex lg:col-span-5 xl:col-span-5 flex-col justify-between overflow-hidden bg-slate-900">
        {!bannerError ? (
          <img
            src={BANNER_IMG}
            alt="Sân trường Tiểu học Phước Hiệp buổi sáng sạch đẹp"
            referrerPolicy="no-referrer"
            onError={() => setBannerError(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-red-950 via-slate-900 to-slate-950" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-slate-950/30" />

        <div className="relative z-10 p-10 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-lg bg-white p-1.5 shadow-sm flex items-center justify-center shrink-0">
            {!emblemError ? (
              <img
                src={EMBLEM_IMG}
                alt="Biểu trưng Liên đội Trường TH&THCS Phước Hiệp"
                referrerPolicy="no-referrer"
                onError={() => setEmblemError(true)}
                className="w-full h-full object-contain"
              />
            ) : (
              <ShieldCheck className="w-6 h-6 text-red-700" />
            )}
          </div>
          <div className="text-white">
            <p className="text-xs font-medium text-slate-200 tracking-wide">
              Đội TNTP Hồ Chí Minh · Khối Tiểu học
            </p>
            <p className="font-display text-base font-bold tracking-tight">
              Trường TH&amp;THCS Phước Hiệp
            </p>
          </div>
        </div>

        <div className="relative z-10 p-10 space-y-5 text-white">
          <h1 className="font-display text-3xl xl:text-4xl font-bold leading-tight tracking-tight">
            Giám sát &amp; Quản trị Thi đua Liên đội
          </h1>
          <p className="text-sm text-slate-200 leading-relaxed max-w-md">
            Thư ký số công tâm, minh bạch theo thang điểm 100 dành cho Sao Nhi đồng và Chi đội —
            đồng hành xây dựng môi trường học đường Xanh – Sạch – Đẹp – An toàn – Thân thiện.
          </p>
          <div className="pt-4 border-t border-white/15 grid grid-cols-3 gap-6">
            <div>
              <p className="font-mono text-2xl font-semibold tabular-nums">60đ</p>
              <p className="text-xs text-slate-300 mt-0.5">Nề nếp Cờ đỏ</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold tabular-nums">0đ</p>
              <p className="text-xs text-slate-300 mt-0.5">Học tập Tiểu học</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold tabular-nums">40đ</p>
              <p className="text-xs text-slate-300 mt-0.5">Phong trào &amp; Hội thi</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Authentication Workspace */}
      <div className="lg:col-span-7 xl:col-span-7 flex flex-col justify-center px-6 py-10 sm:px-12 lg:px-16">
        <div className="w-full max-w-lg mx-auto">
          {/* Mobile Header */}
          <div className="flex items-center gap-3 mb-8 lg:hidden">
            <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 p-1.5 flex items-center justify-center shrink-0">
              {!emblemError ? (
                <img
                  src={EMBLEM_IMG}
                  alt="Biểu trưng Liên đội"
                  referrerPolicy="no-referrer"
                  onError={() => setEmblemError(true)}
                  className="w-full h-full object-contain"
                />
              ) : (
                <ShieldCheck className="w-5 h-5 text-red-700" />
              )}
            </div>
            <div>
              <p className="text-xs text-slate-500">Liên đội Khối Tiểu học</p>
              <p className="font-display font-bold text-slate-900">Trường TH&amp;THCS Phước Hiệp</p>
            </div>
          </div>

          {pendingPasswordChangeUser ? (
            /* MANDATORY FIRST-LOGIN PASSWORD CHANGE */
            <div className="bg-white border border-slate-200 rounded-xl p-8">
              <div className="flex items-center gap-2.5 text-amber-800 text-xs font-medium mb-3">
                <KeyRound className="w-4 h-4 shrink-0" />
                <span>Yêu cầu bảo mật lần đăng nhập đầu tiên</span>
              </div>
              <h2 className="font-display text-2xl font-bold text-slate-900">
                Đổi mật khẩu cá nhân
              </h2>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                Xin chào <span className="font-semibold text-slate-900">{pendingPasswordChangeUser.fullName}</span>.
                Theo quy định phân quyền Liên đội, tài khoản được cấp cần đổi sang mật khẩu riêng trước khi sử dụng hệ thống.
              </p>

              <form onSubmit={handleFirstPasswordChange} className="mt-6 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Mật khẩu tạm hiện tại
                  </label>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    required
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-700"
                    placeholder="Nhập mật khẩu tạm đã được cấp"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Mật khẩu mới (tối thiểu 8 ký tự)
                  </label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    minLength={8}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-700"
                    placeholder="Nhập mật khẩu mới bảo mật"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Xác nhận mật khẩu mới
                  </label>
                  <input
                    type="password"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    required
                    minLength={8}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-700"
                    placeholder="Nhập lại mật khẩu mới"
                  />
                </div>

                {error && (
                  <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                    {error}
                  </p>
                )}

                <div className="pt-2 flex items-center gap-3">
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 px-4 py-2.5 text-sm font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
                  >
                    {loading ? 'Đang cập nhật...' : 'Cập nhật mật khẩu & Vào hệ thống'}
                  </button>
                  <button
                    type="button"
                    onClick={onLogout}
                    className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                  >
                    Quay lại
                  </button>
                </div>
              </form>
            </div>
          ) : !authStatus.bootstrapped ? (
            /* FIRST-RUN ADMIN SETUP / CLAIM */
            <div className="bg-white border border-slate-200 rounded-xl p-8">
              <div className="flex items-center gap-2 text-red-700 text-xs font-medium mb-3">
                <UserCheck className="w-4 h-4 shrink-0" />
                <span>Thiết lập bảo mật lần đầu · Liên đội TH&amp;THCS Phước Hiệp</span>
              </div>
              <h2 className="font-display text-2xl font-bold text-slate-900">
                Kích hoạt tài khoản Tổng phụ trách Đội
              </h2>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                Hệ thống chưa thiết lập mật khẩu quản trị. Vui lòng tạo mật khẩu cho tài khoản{' '}
                <span className="font-mono font-semibold text-slate-900">tpt_phuochiep</span> để bắt đầu vận hành.
              </p>

              <form onSubmit={handleBootstrap} className="mt-6 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Mật khẩu Tổng phụ trách Đội (tối thiểu 8 ký tự)
                  </label>
                  <input
                    type="password"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    required
                    minLength={8}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-700"
                    placeholder="Tạo mật khẩu quản trị"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Xác nhận mật khẩu Tổng phụ trách
                  </label>
                  <input
                    type="password"
                    value={adminConfirm}
                    onChange={(e) => setAdminConfirm(e.target.value)}
                    required
                    minLength={8}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-700"
                    placeholder="Nhập lại mật khẩu quản trị"
                  />
                </div>

                <div className="pt-3 border-t border-slate-100">
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Mật khẩu tạm ban đầu cho Đội Cờ đỏ &amp; GVCN (tùy chọn)
                  </label>
                  <p className="text-xs text-slate-500 mb-2">
                    Nếu điền, các tài khoản Cờ đỏ và GVCN sẽ được kích hoạt ngay và bắt buộc đổi mật khẩu ở lần đăng nhập đầu tiên.
                  </p>
                  <input
                    type="password"
                    value={staffTempPassword}
                    onChange={(e) => setStaffTempPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-700"
                    placeholder="Tối thiểu 6 ký tự (hoặc để trống để cấp sau trong Quản trị)"
                  />
                </div>

                {error && (
                  <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full px-4 py-2.5 text-sm font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors disabled:opacity-60"
                >
                  {loading ? 'Đang khởi tạo...' : 'Kích hoạt & Đăng nhập Tổng phụ trách'}
                </button>
              </form>
            </div>
          ) : (
            /* STANDARD ASSIGNED-ACCOUNT LOGIN */
            <div className="bg-white border border-slate-200 rounded-xl p-8">
              <div className="flex items-center gap-2 text-slate-500 text-xs font-medium mb-2">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>Cổng đăng nhập phân quyền Liên đội</span>
              </div>
              <h2 className="font-display text-2xl font-bold text-slate-900">
                Đăng nhập hệ thống thi đua
              </h2>
              <p className="text-sm text-slate-600 mt-1.5">
                Sử dụng tài khoản được Trường TH&amp;THCS Phước Hiệp cấp theo vai trò phụ trách.
              </p>

              <form onSubmit={handleLogin} className="mt-6 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Tên đăng nhập
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    required
                    autoComplete="username"
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-700"
                    placeholder="Ví dụ: tpt_phuochiep"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Mật khẩu
                  </label>
                  <div className="relative">
                    <input
                      type={showPass ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      autoComplete="current-password"
                      className="w-full px-3.5 py-2.5 pr-11 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-700"
                      placeholder="Nhập mật khẩu tài khoản"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      aria-label={showPass ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {error && (
                  <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full px-4 py-2.5 text-sm font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors disabled:opacity-60"
                >
                  {loading ? 'Đang xác thực...' : 'Đăng nhập'}
                </button>
              </form>

              {/* Directory of Assigned Accounts (Username picker only — no passwords shown) */}
              {authStatus.roster.length > 0 && (
                <div className="mt-7 pt-6 border-t border-slate-200">
                  <p className="text-xs font-medium text-slate-500 mb-3">
                    Danh bạ tài khoản Liên đội (nhấn để điền tên đăng nhập)
                  </p>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                    {authStatus.roster.map((acc) => (
                      <button
                        key={acc.username}
                        type="button"
                        onClick={() => {
                          setUsername(acc.username);
                          setError('');
                        }}
                        className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs transition-colors ${
                          username === acc.username
                            ? 'bg-red-50/70 text-slate-900'
                            : 'bg-white hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-slate-900">{acc.username}</span>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span className="truncate text-slate-600">{ROLE_LABELS[acc.role]}</span>
                          </div>
                        </div>
                        <span className="text-slate-500 shrink-0 whitespace-nowrap">
                          {!acc.activated
                            ? 'Chưa cấp mật khẩu'
                            : acc.mustChangePassword
                              ? 'Đổi MK lần đầu'
                              : 'Đã kích hoạt'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <p className="text-xs text-slate-500 text-center mt-6">
            Liên đội Trường TH&amp;THCS Phước Hiệp · Năm học 2026–2027 · Khối Tiểu học
          </p>
        </div>
      </div>
    </div>
  );
}
