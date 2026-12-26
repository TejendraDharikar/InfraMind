"use client";

import { useEffect, useState } from "react";
import { ROLE_RANK } from "@inframind/contract";
import DashboardLayout from "../../components/DashboardLayout";
import { Field, FormError } from "../../components/AuthForm";
import { api, errorMessage, type PasswordResetLink, type Role, type User } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { formatTimeAgo, ROLE_LABEL } from "../../lib/status";

const ROLES: Role[] = ["VIEWER", "MEMBER", "ADMIN", "SUPER_ADMIN"];

export default function UsersPage() {
  return (
    <DashboardLayout minRole="ADMIN">
      <UserManagement />
    </DashboardLayout>
  );
}

function UserManagement() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [reset, setReset] = useState<{ user: User; link: PasswordResetLink } | null>(null);

  useEffect(() => {
    api
      .getUsers()
      .then(setUsers)
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setIsLoading(false));
  }, []);

  if (!me?.role || !me.organization) return null;
  const myRole = me.role;
  const organizationName = me.organization.name;

  // Same rule as the backend: SUPER_ADMIN manages everyone, others only
  // roles ranked below their own.
  const canManage = (role: Role) =>
    myRole === "SUPER_ADMIN" || ROLE_RANK[role] < ROLE_RANK[myRole];
  const grantableRoles = ROLES.filter(canManage);

  const run = async (id: string, action: () => Promise<void>) => {
    setBusyId(id);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const changeRole = (target: User, role: Role) =>
    run(target.id, async () => {
      const updated = await api.updateUser(target.id, { role });
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
    });

  const resetPassword = (target: User) =>
    run(target.id, async () => {
      setReset(null);
      setReset({ user: target, link: await api.createPasswordReset(target.id) });
    });

  const remove = (target: User) => {
    const question = `Remove ${target.email} from ${organizationName}? Their account stays, with any other organisations it belongs to.`;
    if (!window.confirm(question)) return;
    run(target.id, async () => {
      await api.deleteUser(target.id);
      setUsers((prev) => prev.filter((u) => u.id !== target.id));
    });
  };

  return (
    <>
      <div className="mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white mb-2">Users & Roles</h1>
          <p className="text-slate-400">
            Members of {organizationName}, and what each can change.
          </p>
        </div>
        {!isAdding && (
          <button
            onClick={() => setIsAdding(true)}
            className="bg-electric-blue/20 hover:bg-electric-blue/30 text-electric-blue border border-electric-blue/50 font-medium px-4 py-2 rounded-lg transition-colors text-sm"
          >
            + Add member
          </button>
        )}
      </div>

      <div className="mb-6">
        <FormError message={error} />
      </div>

      {isAdding && (
        <NewUserForm
          roles={grantableRoles}
          onCancel={() => setIsAdding(false)}
          onCreated={(created) => {
            setUsers((prev) => [...prev, created]);
            setIsAdding(false);
          }}
        />
      )}

      {reset && <ResetLink key={reset.link.url} {...reset} onClose={() => setReset(null)} />}

      {/* Below md every row is a block of its own instead of a line in a table. */}
      <div className="glass-card overflow-x-auto">
        <table className="block md:table w-full text-left border-collapse">
          <thead className="hidden md:table-header-group">
            <tr className="border-b border-white/5 bg-white/[0.02]">
              <th className="py-4 px-6 font-semibold text-slate-300 text-sm">User</th>
              <th className="py-4 px-6 font-semibold text-slate-300 text-sm">Role</th>
              <th className="py-4 px-6 font-semibold text-slate-300 text-sm">Joined</th>
              <th className="py-4 px-6" />
            </tr>
          </thead>
          <tbody className="block md:table-row-group divide-y divide-white/5">
            {isLoading ? (
              <tr className="block md:table-row">
                <td colSpan={4} className="block md:table-cell py-10 text-center text-slate-500">Loading users...</td>
              </tr>
            ) : (
              users.map((user) => {
                const isMe = user.id === me.id;
                const editable = !isMe && canManage(user.role);
                const busy = busyId === user.id;
                return (
                  <tr key={user.id} className="block md:table-row p-4 md:p-0 space-y-3 md:space-y-0 hover:bg-white/[0.02] transition-colors">
                    <td className="block md:table-cell md:py-4 md:px-6 break-words">
                      <p className="font-medium text-slate-200">
                        {user.name ?? "—"} {isMe && <span className="text-xs text-electric-blue ml-1">(you)</span>}
                      </p>
                      <p className="text-sm text-slate-400">{user.email}</p>
                    </td>
                    <td className="block md:table-cell md:py-4 md:px-6">
                      {editable ? (
                        <select
                          aria-label={`Role for ${user.email}`}
                          value={user.role}
                          disabled={busy}
                          onChange={(e) => changeRole(user, e.target.value as Role)}
                          className="bg-navy-800 border border-white/10 text-slate-200 text-sm rounded-lg px-3 py-1.5 focus:outline-none focus:border-electric-blue/50"
                        >
                          {grantableRoles.map((role) => (
                            <option key={role} value={role}>{ROLE_LABEL[role]}</option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-sm text-slate-300">{ROLE_LABEL[user.role]}</span>
                      )}
                    </td>
                    <td className="hidden md:table-cell py-4 px-6 text-sm text-slate-400">{formatTimeAgo(user.createdAt)}</td>
                    <td className="block md:table-cell md:py-4 md:px-6 md:text-right whitespace-nowrap">
                      {editable && (
                        <>
                          <button
                            onClick={() => resetPassword(user)}
                            disabled={busy}
                            className="mr-2 text-sm font-medium px-3 py-1.5 rounded-lg border border-white/10 text-slate-300 hover:bg-white/5 transition-colors disabled:opacity-50"
                          >
                            Reset password
                          </button>
                          <button
                            onClick={() => remove(user)}
                            disabled={busy}
                            className="text-sm font-medium px-3 py-1.5 rounded-lg border border-red-500/30 text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-50"
                          >
                            Remove
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** Shows a new reset link once, to copy and pass on. */
function ResetLink({
  user,
  link,
  onClose,
}: {
  user: User;
  link: PasswordResetLink;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(link.url);
    setCopied(true);
  };

  return (
    <section aria-label="Password reset link" className="glass-card mb-6 p-5 space-y-3">
      <div>
        <h3 className="font-medium text-slate-200">Password reset link for {user.email}</h3>
        <p className="text-xs text-slate-400 mt-1">
          Send it only to them: whoever opens it can choose their password. It works once, until{" "}
          {new Date(link.expiresAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}, and isn&apos;t
          shown again. A new link replaces this one.
        </p>
      </div>
      <input
        readOnly
        aria-label="Reset link"
        value={link.url}
        onFocus={(e) => e.target.select()}
        className="w-full bg-navy-900 border border-white/10 rounded-lg px-3 py-2.5 font-mono text-xs text-slate-200 focus:outline-none focus:border-electric-blue/50"
      />
      <div className="flex gap-3 justify-end">
        <button type="button" onClick={onClose} className="text-slate-400 hover:text-white px-4 py-2 text-sm font-medium">
          Close
        </button>
        <button
          type="button"
          onClick={copy}
          className="bg-electric-blue hover:bg-blue-500 text-white px-5 py-2 text-sm font-medium rounded-lg transition-colors"
        >
          {copied ? "Copied" : "Copy link"}
        </button>
      </div>
    </section>
  );
}

function NewUserForm({
  roles,
  onCreated,
  onCancel,
}: {
  roles: Role[];
  onCreated: (user: User) => void;
  onCancel: () => void;
}) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("MEMBER");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onCreated(
        await api.createUser({
          email,
          name: name.trim() || undefined,
          password: password || undefined,
          role,
        }),
      );
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="glass-card mb-6 p-5 space-y-4">
      <div>
        <h3 className="font-medium text-slate-200">Add a member</h3>
        <p className="text-xs text-slate-400 mt-1">
          If the email already has an Inframind account, it joins with its own password. Otherwise a
          new account is created with the password below; pass it on, and they can change it under
          Settings.
        </p>
      </div>
      <FormError message={error} />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Field label="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Field label="Name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
        <Field
          label="Initial password (new accounts only)"
          type="password"
          autoComplete="new-password"
          minLength={8}
          maxLength={128}
          hint="Share it securely; they can change it under Settings."
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <label className="block">
          <span className="block text-xs font-medium text-slate-300 mb-1.5">Role</span>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
            className="w-full bg-navy-800 border border-white/10 rounded-lg px-3 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-electric-blue/50"
          >
            {roles.map((r) => (
              <option key={r} value={r}>{ROLE_LABEL[r]}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex gap-3 justify-end">
        <button type="button" onClick={onCancel} className="text-slate-400 hover:text-white px-4 py-2 text-sm font-medium">
          Cancel
        </button>
        <button
          type="submit"
          disabled={busy}
          className="bg-electric-blue hover:bg-blue-500 text-white px-5 py-2 text-sm font-medium rounded-lg transition-colors disabled:opacity-50"
        >
          {busy ? "Adding..." : "Add member"}
        </button>
      </div>
    </form>
  );
}
