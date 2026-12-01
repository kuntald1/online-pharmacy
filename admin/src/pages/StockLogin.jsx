import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Phone, Lock, Eye, EyeOff, ArrowRight, RefreshCw, ShieldCheck, ScanLine, BellRing, Heart } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import Logo from "../components/Logo";

// Optional hero photo: drop a file at admin/public/stock-login-bg.jpg.
// If it is missing the soft gradient below is shown instead.
const HERO = `${import.meta.env.BASE_URL}stock-login-bg.jpg`;

const FEATURES = [
  { icon: RefreshCw, label: "Real-Time\nTracking", tint: "#E3F6EC", color: "#2E9E6B" },
  { icon: ShieldCheck, label: "Secure &\nCompliant", tint: "#E4F1FB", color: "#2B7FC9" },
  { icon: ScanLine, label: "Accurate\nStock Audits", tint: "#EFE8FA", color: "#7B55C9" },
  { icon: BellRing, label: "Low Stock\nAlerts", tint: "#E0F5F7", color: "#1C9AB0" },
  { icon: Heart, label: "Uninterrupted\nCare", tint: "#FDF0DD", color: "#E39A2D" },
];

export default function StockLogin() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await login(phone, password);
      navigate("/");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const fieldCls =
    "w-full rounded-xl bg-[#F1F6FA] border border-transparent focus:border-teal focus:bg-white outline-none pl-10 pr-10 py-3 text-sm text-ink placeholder:text-ink-soft/70 transition-colors";

  return (
    <div
      className="relative min-h-screen overflow-hidden"
      style={{ background: "linear-gradient(135deg, #F3FBF9 0%, #E7F6F3 55%, #DDF1EF 100%)" }}
    >
      {/* hero photo, faded into the page on its left edge */}
      <div
        className="hidden lg:block absolute inset-y-0 right-0 w-[56%] bg-cover bg-[position:70%_center]"
        style={{
          backgroundImage: `url(${HERO})`,
          WebkitMaskImage: "linear-gradient(to right, transparent 0%, #000 30%)",
          maskImage: "linear-gradient(to right, transparent 0%, #000 30%)",
        }}
      />

      <div className="hidden lg:block absolute z-10 top-10 left-[27%]">
        <Logo size="lg" />
        <div className="mt-1 h-px w-full" style={{ background: "#F0A53A", opacity: 0.6 }} />
      </div>

      <div className="relative z-10 min-h-screen flex flex-col">
        <div className="flex-1 flex flex-col lg:flex-row items-center gap-10 px-6 sm:px-10 lg:px-14 py-10">
          {/* login card */}
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-[340px] bg-white rounded-3xl p-7"
            style={{ boxShadow: "0 12px 40px rgba(2,166,148,0.14)" }}
          >
            <div className="mb-6">
              <Logo size="lg" />
            </div>
            <h1 className="font-display font-semibold text-2xl text-ink">Welcome Back!</h1>
            <p className="text-sm text-ink-soft mt-1 mb-5">Login to your account to continue</p>

            <div className="relative mb-3">
              <Phone size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-soft" />
              <input
                className={fieldCls}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Phone number"
                autoComplete="username"
                required
              />
            </div>
            <div className="relative mb-4">
              <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-amber" />
              <input
                type={show ? "text" : "password"}
                className={fieldCls}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                autoComplete="current-password"
                required
              />
              <button
                type="button"
                onClick={() => setShow((s) => !s)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-ink-soft hover:text-ink"
                aria-label={show ? "Hide password" : "Show password"}
              >
                {show ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>

            {error && <p className="text-red text-sm mb-3 bg-red-light rounded-lg px-3 py-2">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-medium text-white disabled:opacity-70"
              style={{ background: "linear-gradient(90deg, #2BB48C 0%, #1AA6BE 100%)", boxShadow: "0 8px 20px rgba(26,166,190,0.30)" }}
            >
              {loading ? "Signing in…" : <>Sign In <ArrowRight size={16} /></>}
            </button>
          </form>

          {/* headline */}
          <div className="max-w-xl lg:ml-6 text-center lg:text-left">
            <h2 className="font-display font-bold text-4xl sm:text-5xl leading-tight" style={{ color: "#12234A" }}>
              Smarter <span style={{ color: "#2A9D5F" }}>Stock &amp; Inventory Management</span> for a Healthier Tomorrow
            </h2>
            <p className="mt-4 text-lg" style={{ color: "#12234A" }}>Streamlined. Precise. Connected.</p>
            <div className="mt-2 h-0.5 w-40 rounded-full mx-auto lg:mx-0" style={{ background: "#2A9D5F" }} />
          </div>
        </div>

        {/* feature strip */}
        <div className="px-6 sm:px-10 lg:px-14 pb-6">
          <div
            className="mx-auto lg:mx-0 lg:ml-[27%] max-w-4xl bg-white/95 rounded-2xl px-4 py-4 grid grid-cols-2 sm:grid-cols-5 gap-4"
            style={{ boxShadow: "0 8px 30px rgba(20,32,31,0.08)" }}
          >
            {FEATURES.map(({ icon: Icon, label, tint, color }) => (
              <div key={label} className="flex flex-col items-center text-center">
                <span className="h-10 w-10 rounded-full flex items-center justify-center mb-1.5" style={{ background: tint, color }}>
                  <Icon size={18} />
                </span>
                <span className="text-xs font-medium text-ink whitespace-pre-line leading-tight">{label}</span>
              </div>
            ))}
          </div>
          <p className="text-right text-xs text-ink-soft mt-3">Healthy Labs • Healthier Communities</p>
        </div>
      </div>
    </div>
  );
}
