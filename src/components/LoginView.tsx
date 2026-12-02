import { ShieldCheck, Activity, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

export function LoginView() {
  const { signInWithGoogle, authError } = useAuth();

  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100 flex flex-col justify-center items-center px-6 py-12">
      <div className="w-full max-w-md bg-[#111827] border border-slate-800 rounded-lg p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-md bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-slate-100">
              EGAT CP Rectifier Monitoring
            </h1>
            <p className="text-xs text-slate-400">
              Cathodic Protection SCADA Control Center
            </p>
          </div>
        </div>

        <div className="border-t border-slate-800 pt-6 space-y-4">
          <p className="text-sm text-slate-300 leading-relaxed">
            Sign in with an authorized operator account to monitor transformer rectifier stations,
            inspect historical PostgreSQL telemetry, and manage ESP8266 MQTT credentials.
          </p>

          <div className="space-y-2.5 text-xs text-slate-400 pt-1">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Real-time WebSocket telemetry & NACE CSE potential alarming</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Lock className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>Server-side Mosquitto MQTT authentication & hashed device tokens</span>
            </div>
          </div>

          {authError && (
            <div className="p-3 rounded-md bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
              {authError}
            </div>
          )}

          <button
            type="button"
            onClick={signInWithGoogle}
            className="w-full mt-2 py-2.5 px-4 rounded-md bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            Sign in with Google
          </button>
        </div>
      </div>
    </div>
  );
}
