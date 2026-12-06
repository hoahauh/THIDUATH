import React, { useEffect, useState } from 'react';
import { KeyRound, Save, UserPlus } from 'lucide-react';
import { api } from '../lib/api.ts';
import { ROLE_LABELS } from '../shared/scoring.ts';
import type { EmulationWeek, SchoolClass, ScoringRule, UserPublic, UserRole } from '../shared/types.ts';
import { GoogleSheetSyncPanel } from './GoogleSheetSyncPanel.tsx';

interface AdminConfigViewProps {
  classes: SchoolClass[];
  rules: ScoringRule[];
  weeks: EmulationWeek[];
  onDataChanged: () => Promise<void>;
}

export function AdminConfigView({ classes, rules, weeks, onDataChanged }: AdminConfigViewProps) {
  const [subTab, setSubTab] = useState<'users' | 'rules' | 'sheets'>('users');

  // Users management state
  const [users, setUsers] = useState<UserPublic[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [newUsername, setNewUsername] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('red_flag');
  const [newTempPass, setNewTempPass] = useState('');
  const [newAssignedIds, setNewAssignedIds] = useState<number[]>([]);
  const [resetPassMap, setResetPassMap] = useState<Record<number, string>>({});

  // Rules edit state
  const [ruleDrafts, setRuleDrafts] = useState<Record<string, ScoringRule>>({});
  const [savingRuleId, setSavingRuleId] = useState<string | null>(null);

  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadUsers = async () => {
    setLoadingUsers(true);
    try {
      const res = await api.getAdminUsers();
      setUsers(res.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách tài khoản.');
    } finally {
      setLoadingUsers(false);
    }
  };

  useEffect(() => {
    void loadUsers();
  }, []);

  useEffect(() => {
    const map: Record<string, ScoringRule> = {};
    for (const r of rules) map[r.id] = { ...r };
    setRuleDrafts(map);
  }, [rules]);

  const toggleClassInSelection = (id: number) => {
    if (newRole === 'homeroom_teacher') {
      setNewAssignedIds([id]);
      return;
    }
    setNewAssignedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await api.createAdminUser({
        username: newUsername,
        fullName: newFullName,
        role: newRole,
        tempPassword: newTempPass,
        assignedClassIds: newRole === 'admin' ? [] : newAssignedIds,
      });
      setNewUsername('');
      setNewFullName('');
      setNewTempPass('');
      setNewAssignedIds([]);
      setNotice('Đã cấp tài khoản mới. Người dùng sẽ bắt buộc đổi mật khẩu ở lần đăng nhập đầu tiên.');
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo tài khoản.');
    }
  };

  const handleResetUserPassword = async (userId: number) => {
    const temp = (resetPassMap[userId] || '').trim();
    if (temp.length < 6) {
      setError('Mật khẩu tạm cấp lại phải có tối thiểu 6 ký tự.');
      return;
    }
    setError('');
    setNotice('');
    try {
      await api.updateAdminUser(userId, { resetPassword: temp });
      setResetPassMap((prev) => ({ ...prev, [userId]: '' }));
      setNotice('Đã cấp mật khẩu tạm mới và kích hoạt yêu cầu đổi mật khẩu lần đầu.');
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đặt lại mật khẩu.');
    }
  };

  const handleSaveRule = async (ruleId: string) => {
    const draft = ruleDrafts[ruleId];
    if (!draft) return;
    setSavingRuleId(ruleId);
    setError('');
    setNotice('');
    try {
      await api.updateRule(ruleId, {
        name: draft.name,
        points: draft.points,
        extraClassPoints: draft.extraClassPoints,
        note: draft.note,
        isActive: draft.isActive,
      });
      setNotice(`Đã cập nhật tiêu chí "${draft.name}".`);
      await onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật tiêu chí.');
    } finally {
      setSavingRuleId(null);
    }
  };

  const classNameById = new Map(classes.map((c) => [c.id, c.name]));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs text-slate-500">
            Quyền quản trị cao nhất — Tổng phụ trách Đội Trường TH&amp;THCS Phước Hiệp
          </p>
          <h1 className="font-display text-2xl font-bold text-slate-900 mt-1">
            Cấu hình Thang điểm &amp; Phân quyền Tài khoản
          </h1>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setSubTab('users')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              subTab === 'users' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Tài khoản &amp; Phân quyền (3.1)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('rules')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              subTab === 'rules' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Cấu hình Mức điểm (3.2)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('sheets')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              subTab === 'sheets' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Google Sheet Online (3.3)
          </button>
        </div>
      </div>

      {subTab !== 'sheets' && error && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-sm rounded-lg px-4 py-3">
          {error}
        </div>
      )}
      {subTab !== 'sheets' && notice && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm rounded-lg px-4 py-3">
          {notice}
        </div>
      )}

      {subTab === 'sheets' ? (
        <GoogleSheetSyncPanel weeks={weeks} onDataChanged={onDataChanged} />
      ) : subTab === 'users' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Issue New Account Form */}
          <form
            onSubmit={handleCreateUser}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-red-700" />
              <h2 className="font-display text-base font-bold text-slate-900">
                Cấp tài khoản mới (Bắt buộc đổi MK lần đầu)
              </h2>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Tên đăng nhập</label>
                <input
                  type="text"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  required
                  placeholder="vd: gvcn_2a"
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Vai trò RBAC</label>
                <select
                  value={newRole}
                  onChange={(e) => {
                    setNewRole(e.target.value as UserRole);
                    setNewAssignedIds([]);
                  }}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                >
                  <option value="red_flag">Đội Cờ đỏ (Nhập liệu)</option>
                  <option value="homeroom_teacher">Giáo viên chủ nhiệm</option>
                  <option value="admin">Tổng phụ trách (Admin)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Họ tên / Đơn vị</label>
              <input
                type="text"
                value={newFullName}
                onChange={(e) => setNewFullName(e.target.value)}
                required
                placeholder="Ví dụ: Cô Phạm Ngọc Bích (GVCN 2A)"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Mật khẩu tạm ban đầu (tối thiểu 6 ký tự)
              </label>
              <input
                type="password"
                value={newTempPass}
                onChange={(e) => setNewTempPass(e.target.value)}
                required
                minLength={6}
                placeholder="Nhập mật khẩu tạm để bàn giao"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>

            {newRole !== 'admin' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  {newRole === 'homeroom_teacher'
                    ? 'Chọn 01 lớp chủ nhiệm phụ trách'
                    : 'Chọn các lớp Đội Cờ đỏ được phép nhập điểm'}
                </label>
                <div className="grid grid-cols-5 gap-1.5">
                  {classes.map((c) => {
                    const selected = newAssignedIds.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => toggleClassInSelection(c.id)}
                        className={`py-1.5 text-xs font-mono font-semibold rounded border transition-colors ${
                          selected
                            ? 'bg-red-700 text-white border-red-700'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {c.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <button
              type="submit"
              className="w-full px-4 py-2.5 text-sm font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors"
            >
              Cấp tài khoản
            </button>
          </form>

          {/* Existing Users Table */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-bold text-slate-900">
                Danh sách tài khoản hệ thống ({users.length})
              </h2>
            </div>
            <div className="divide-y divide-slate-100">
              {loadingUsers ? (
                <div className="p-6 text-sm text-slate-500">Đang tải danh sách tài khoản...</div>
              ) : (
                users.map((u) => (
                  <div key={u.id} className="p-5 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900 text-sm">
                          {u.fullName}{' '}
                          <span className="font-mono text-xs text-slate-500">(@{u.username})</span>
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {ROLE_LABELS[u.role]}
                          {u.role !== 'admin' && (
                            <>
                              {' '}
                              · Phụ trách:{' '}
                              <strong className="text-slate-700">
                                {u.assignedClassIds.length
                                  ? u.assignedClassIds.map((id) => classNameById.get(id)).join(', ')
                                  : 'Chưa phân công'}
                              </strong>
                            </>
                          )}
                        </p>
                      </div>
                      <span className="text-xs font-medium text-slate-600 whitespace-nowrap">
                        {!u.passwordConfigured
                          ? 'Chưa cấp mật khẩu'
                          : u.mustChangePassword
                            ? 'Chờ đổi MK lần đầu'
                            : 'Đang hoạt động'}
                      </span>
                    </div>

                    {u.username !== 'tpt_phuochiep' && (
                      <div className="flex items-center gap-2">
                        <input
                          type="password"
                          value={resetPassMap[u.id] || ''}
                          onChange={(e) =>
                            setResetPassMap((prev) => ({ ...prev, [u.id]: e.target.value }))
                          }
                          placeholder="Nhập mật khẩu tạm để cấp / đặt lại (≥ 6 ký tự)"
                          className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => handleResetUserPassword(u.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>Cấp mật khẩu tạm</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : (
        /* Scoring Rules Configuration */
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-bold text-slate-900">
              Cấu hình Thang điểm Nề nếp (60đ) &amp; Phong trào (40đ)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Điểm Học tập được cố định 0 điểm theo quy định cấp Tiểu học. Thay đổi mức điểm bên dưới sẽ áp dụng tức thời vào công thức tính điểm.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="py-3 pl-6 pr-2">Nhóm</th>
                  <th className="py-3 px-2">Tên tiêu chí &amp; Ghi chú quy định</th>
                  <th className="py-3 px-2 w-28 text-right">Điểm/đơn vị</th>
                  <th className="py-3 px-2 w-28 text-right">Phụ trừ/lớp</th>
                  <th className="py-3 px-2 w-20 text-center">Bật</th>
                  <th className="py-3 pl-2 pr-6 w-24 text-right">Lưu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {rules.map((r) => {
                  const d = ruleDrafts[r.id] || r;
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/50">
                      <td className="py-3 pl-6 pr-2 whitespace-nowrap text-slate-600 font-medium">
                        {d.categoryLabel}
                        <span className="block text-[11px] text-slate-400">
                          {d.section === 'discipline' ? 'Nề nếp' : 'Phong trào'}
                        </span>
                      </td>
                      <td className="py-3 px-2 space-y-1">
                        <input
                          type="text"
                          value={d.name}
                          onChange={(e) =>
                            setRuleDrafts((prev) => ({
                              ...prev,
                              [r.id]: { ...d, name: e.target.value },
                            }))
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded"
                        />
                        <input
                          type="text"
                          value={d.note}
                          onChange={(e) =>
                            setRuleDrafts((prev) => ({
                              ...prev,
                              [r.id]: { ...d, note: e.target.value },
                            }))
                          }
                          className="w-full px-2.5 py-1 text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded"
                        />
                      </td>
                      <td className="py-3 px-2">
                        <input
                          type="number"
                          step="0.25"
                          value={d.points}
                          onChange={(e) =>
                            setRuleDrafts((prev) => ({
                              ...prev,
                              [r.id]: { ...d, points: Number(e.target.value) },
                            }))
                          }
                          className="w-full px-2 py-1.5 text-right font-mono text-xs bg-white border border-slate-300 rounded tabular-nums"
                        />
                      </td>
                      <td className="py-3 px-2">
                        <input
                          type="number"
                          step="0.25"
                          value={d.extraClassPoints}
                          onChange={(e) =>
                            setRuleDrafts((prev) => ({
                              ...prev,
                              [r.id]: { ...d, extraClassPoints: Number(e.target.value) },
                            }))
                          }
                          className="w-full px-2 py-1.5 text-right font-mono text-xs bg-white border border-slate-300 rounded tabular-nums"
                        />
                      </td>
                      <td className="py-3 px-2 text-center">
                        <input
                          type="checkbox"
                          checked={d.isActive}
                          onChange={(e) =>
                            setRuleDrafts((prev) => ({
                              ...prev,
                              [r.id]: { ...d, isActive: e.target.checked },
                            }))
                          }
                          className="rounded border-slate-300 text-red-700 focus:ring-red-700"
                        />
                      </td>
                      <td className="py-3 pl-2 pr-6 text-right">
                        <button
                          type="button"
                          onClick={() => handleSaveRule(r.id)}
                          disabled={savingRuleId === r.id}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded disabled:opacity-50"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>Lưu</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
