import React, { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { X, LogIn, UserPlus, Eye, EyeOff, Loader2 } from "lucide-react";
import { authClient, captureToken, clearToken } from "../lib/auth";

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuth: (user: { name: string; email: string } | null) => void;
}

type Mode = "sign-in" | "sign-up";

export function AuthModal({ open, onClose, onAuth }: AuthModalProps) {
  const [mode, setMode] = useState<Mode>("sign-in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const reset = () => {
    setName(""); setEmail(""); setPassword(""); setError(""); setShowPass(false);
  };

  const switchMode = (m: Mode) => { reset(); setMode(m); };

  const submit = async () => {
    setError("");
    if (!email || !password) { setError("Email and password required"); return; }
    if (mode === "sign-up" && !name) { setError("Name required"); return; }
    if (password.length < 8) { setError("Password must be at least 8 characters"); return; }

    setLoading(true);
    try {
      if (mode === "sign-up") {
        const res = await authClient.signUp.email(
          { name, email, password },
          { onSuccess: captureToken }
        );
        if (res.error) { setError(res.error.message ?? "Sign up failed"); setLoading(false); return; }
        onAuth({ name, email });
      } else {
        const res = await authClient.signIn.email(
          { email, password },
          { onSuccess: captureToken }
        );
        if (res.error) { setError(res.error.message ?? "Sign in failed"); setLoading(false); return; }
        const user = res.data?.user;
        onAuth({ name: user?.name ?? email.split("@")[0], email });
      }
      reset();
      onClose();
    } catch {
      setError("Something went wrong. Try again.");
    }
    setLoading(false);
  };

  const handleKey = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") submit();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="auth-backdrop"
          className="fixed inset-0 z-[300] flex items-center justify-center"
          style={{ background: "rgba(0,0,0,0.75)", backdropFilter: "blur(6px)" }}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
          <motion.div
            key="auth-panel"
            className="relative w-full max-w-sm mx-4 rounded-2xl overflow-hidden"
            style={{
              background: "linear-gradient(160deg, #0e0e18 0%, #12121e 100%)",
              border: "1px solid rgba(130,130,220,0.2)",
              boxShadow: "0 0 60px rgba(80,80,180,0.15), 0 20px 60px rgba(0,0,0,0.6)",
            }}
            initial={{ opacity: 0, scale: 0.92, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 20 }}
            transition={{ type: "spring", damping: 24, stiffness: 280 }}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 pt-6 pb-4"
              style={{ borderBottom: "1px solid rgba(130,130,220,0.1)" }}>
              <div>
                <div className="font-black tracking-[0.2em] text-sm uppercase"
                  style={{ color: "#8888cc" }}>RIDDIM</div>
                <div className="font-mono text-xs tracking-widest mt-0.5"
                  style={{ color: "#444466" }}>BVD V5.0</div>
              </div>
              <button onClick={onClose}
                className="w-7 h-7 flex items-center justify-center rounded-lg transition-colors"
                style={{ color: "#444466" }}
                onMouseEnter={e => (e.currentTarget.style.color = "#8888cc")}
                onMouseLeave={e => (e.currentTarget.style.color = "#444466")}
              >
                <X size={16} />
              </button>
            </div>

            {/* Tab switcher */}
            <div className="flex mx-6 mt-5 rounded-lg overflow-hidden"
              style={{ background: "#0a0a12", border: "1px solid rgba(130,130,220,0.12)" }}>
              {(["sign-in", "sign-up"] as Mode[]).map((m) => (
                <button key={m} onClick={() => switchMode(m)}
                  className="flex-1 py-2 text-xs font-mono tracking-widest uppercase transition-all"
                  style={{
                    background: mode === m ? "rgba(130,130,220,0.15)" : "transparent",
                    color: mode === m ? "#aaaadd" : "#444466",
                    borderRight: m === "sign-in" ? "1px solid rgba(130,130,220,0.12)" : "none",
                  }}>
                  {m === "sign-in" ? "SIGN IN" : "SIGN UP"}
                </button>
              ))}
            </div>

            {/* Form */}
            <div className="px-6 py-5 flex flex-col gap-3">
              <AnimatePresence mode="wait">
                {mode === "sign-up" && (
                  <motion.div key="name-field"
                    initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.18 }}>
                    <InputField label="NAME" value={name} onChange={setName} placeholder="Your name"
                      onKeyDown={handleKey} />
                  </motion.div>
                )}
              </AnimatePresence>

              <InputField label="EMAIL" value={email} onChange={setEmail}
                placeholder="your@email.com" type="email" onKeyDown={handleKey} />

              <div className="flex flex-col gap-1">
                <label className="font-mono text-[9px] tracking-[0.3em]" style={{ color: "#444466" }}>PASSWORD</label>
                <div className="relative">
                  <input
                    type={showPass ? "text" : "password"}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    onKeyDown={handleKey}
                    placeholder="Min. 8 characters"
                    className="w-full rounded-lg px-3 pr-9 py-2.5 text-sm font-mono outline-none transition-all"
                    style={{
                      background: "#080810",
                      border: "1px solid rgba(130,130,220,0.15)",
                      color: "#cccce8",
                      caretColor: "#8888cc",
                    }}
                    onFocus={e => (e.target.style.borderColor = "rgba(130,130,220,0.4)")}
                    onBlur={e => (e.target.style.borderColor = "rgba(130,130,220,0.15)")}
                  />
                  <button onClick={() => setShowPass(v => !v)} type="button"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2"
                    style={{ color: "#444466" }}>
                    {showPass ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                </div>
              </div>

              {/* Error */}
              <AnimatePresence>
                {error && (
                  <motion.div key="err"
                    initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                    className="rounded-lg px-3 py-2 text-xs font-mono"
                    style={{ background: "rgba(255,60,60,0.08)", border: "1px solid rgba(255,60,60,0.2)", color: "#ff8080" }}>
                    {error}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Submit */}
              <button onClick={submit} disabled={loading}
                className="mt-1 w-full py-3 rounded-lg flex items-center justify-center gap-2 text-xs font-mono tracking-widest uppercase font-bold transition-all"
                style={{
                  background: loading ? "rgba(80,80,160,0.3)" : "linear-gradient(135deg, rgba(100,100,200,0.3) 0%, rgba(80,80,160,0.4) 100%)",
                  border: "1px solid rgba(130,130,220,0.35)",
                  color: loading ? "#555588" : "#aaaadd",
                  cursor: loading ? "not-allowed" : "pointer",
                }}
                onMouseEnter={e => { if (!loading) e.currentTarget.style.background = "linear-gradient(135deg, rgba(120,120,220,0.4) 0%, rgba(100,100,180,0.5) 100%)"; }}
                onMouseLeave={e => { if (!loading) e.currentTarget.style.background = "linear-gradient(135deg, rgba(100,100,200,0.3) 0%, rgba(80,80,160,0.4) 100%)"; }}
              >
                {loading
                  ? <Loader2 size={14} className="animate-spin" />
                  : mode === "sign-in" ? <><LogIn size={13} /> SIGN IN</> : <><UserPlus size={13} /> CREATE ACCOUNT</>
                }
              </button>
            </div>

            {/* Footer glow line */}
            <div className="h-px mx-6 mb-6 rounded-full"
              style={{ background: "linear-gradient(90deg, transparent, rgba(130,130,220,0.2), transparent)" }} />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function InputField({ label, value, onChange, placeholder, type = "text", onKeyDown }: {
  label: string; value: string; onChange: (v: string) => void;
  placeholder?: string; type?: string; onKeyDown?: (e: React.KeyboardEvent) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="font-mono text-[9px] tracking-[0.3em]" style={{ color: "#444466" }}>{label}</label>
      <input
        type={type} value={value} onChange={e => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        className="w-full rounded-lg px-3 py-2.5 text-sm font-mono outline-none transition-all"
        style={{
          background: "#080810",
          border: "1px solid rgba(130,130,220,0.15)",
          color: "#cccce8",
          caretColor: "#8888cc",
        }}
        onFocus={e => (e.target.style.borderColor = "rgba(130,130,220,0.4)")}
        onBlur={e => (e.target.style.borderColor = "rgba(130,130,220,0.15)")}
      />
    </div>
  );
}

/* ---------- Sign-out helper component ---------- */
interface UserMenuProps {
  user: { name: string; email: string } | null;
  onSignOut: () => void;
  onOpenAuth: () => void;
}

export function UserMenu({ user, onSignOut, onOpenAuth }: UserMenuProps) {
  const [open, setOpen] = useState(false);

  if (!user) {
    return (
      <button
        onClick={onOpenAuth}
        className="w-7 h-7 flex items-center justify-center rounded-lg transition-all active:scale-90"
        style={{
          background: "rgba(130,130,220,0.08)",
          border: "1px solid rgba(130,130,220,0.18)",
          color: "#8888cc",
        }}
        onMouseEnter={e => (e.currentTarget.style.background = "rgba(130,130,220,0.15)")}
        onMouseLeave={e => (e.currentTarget.style.background = "rgba(130,130,220,0.08)")}
        title="Sign In"
      >
        <LogIn size={12} />
      </button>
    );
  }

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(v => !v)}
        className="w-7 h-7 flex items-center justify-center rounded-lg transition-all active:scale-90"
        style={{
          background: "rgba(100,180,100,0.08)",
          border: "1px solid rgba(100,180,100,0.18)",
          color: "#88cc88",
        }}
        onMouseEnter={e => (e.currentTarget.style.background = "rgba(100,180,100,0.15)")}
        onMouseLeave={e => (e.currentTarget.style.background = "rgba(100,180,100,0.08)")}
        title={user.name}
      >
        <span className="w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-black"
          style={{ background: "rgba(100,180,100,0.25)", color: "#88cc88" }}>
          {user.name[0]?.toUpperCase()}
        </span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            key="user-menu"
            className="absolute right-0 top-full mt-1.5 rounded-xl overflow-hidden z-50 min-w-[160px]"
            style={{
              background: "#0e0e18",
              border: "1px solid rgba(130,130,220,0.15)",
              boxShadow: "0 8px 32px rgba(0,0,0,0.6)",
            }}
            initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.15 }}
          >
            <div className="px-3 py-2.5" style={{ borderBottom: "1px solid rgba(130,130,220,0.1)" }}>
              <div className="text-[10px] font-mono" style={{ color: "#8888aa" }}>{user.name}</div>
              <div className="text-[9px] font-mono mt-0.5" style={{ color: "#444466" }}>{user.email}</div>
            </div>
            <button
              onClick={() => { setOpen(false); onSignOut(); }}
              className="w-full flex items-center gap-2 px-3 py-2.5 text-[10px] font-mono tracking-wider uppercase transition-colors"
              style={{ color: "#ff8080" }}
              onMouseEnter={e => (e.currentTarget.style.background = "rgba(255,80,80,0.06)")}
              onMouseLeave={e => (e.currentTarget.style.background = "transparent")}
            >
              <X size={11} /> Sign Out
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
