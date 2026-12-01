import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { UserSquare2, Briefcase, Eye, EyeOff, ArrowLeft } from 'lucide-react';
import { loginUser, warmUpAuthConnection } from '../lib/api';
import { AmbientBackdrop, smoothEase } from './MotionEffects';

interface LoginScreenProps {
  onLoginSuccess: (userData: { username: string; role: string; complex?: string }) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = React.memo(({ onLoginSuccess }) => {
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // تهيئة اتصال قاعدة البيانات بالخلفية فور فتح صفحة الدخول لتسريع التحقق عند الضغط على زر الدخول
  useEffect(() => {
    warmUpAuthConnection();
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoggingIn) return;
    setIsLoggingIn(true);
    setLoginError('');
    try {
      const data = await loginUser(loginUsername, loginPassword);
      if (data.success) {
        onLoginSuccess({
          username: data.username,
          role: data.role,
          complex: data.complex,
        });
      } else {
        setLoginError(data.error || 'خطأ في تسجيل الدخول');
      }
    } catch {
      setLoginError('تعذر الاتصال بالخادم');
    } finally {
      setIsLoggingIn(false);
    }
  };

  return (
    <div
      id="login-container"
      className="min-h-screen flex flex-col justify-center items-center p-4 font-sans dir-rtl text-right relative overflow-hidden bg-slate-900/10"
      dir="rtl"
    >
      <AmbientBackdrop variant="login" />

      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.38, ease: smoothEase }}
        className="glass-surface-strong card-sheen-hover pro-surface-card p-8 sm:p-10 rounded-[2rem] shadow-[0_24px_64px_-16px_rgba(15,23,42,0.24)] w-full max-w-md border border-white/85 flex flex-col items-center relative overflow-hidden z-10"
      >
        <div className="absolute top-0 left-0 right-0 h-2 bg-gradient-to-r from-blue-600 via-sky-400 to-emerald-400 gradient-flow-bar" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-20 w-56 h-56 rounded-full"
          style={{ background: 'radial-gradient(circle, rgba(96,165,250,0.22) 0%, transparent 70%)' }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-20 w-56 h-56 rounded-full"
          style={{ background: 'radial-gradient(circle, rgba(52,211,153,0.2) 0%, transparent 70%)' }}
        />

        <motion.img
          initial={{ opacity: 0, scale: 0.9, y: -8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ delay: 0.05, type: 'spring', stiffness: 280, damping: 22 }}
          src="/1000099843-removebg-preview.png"
          alt="التنمية المتكاملة"
          className="h-32 object-contain mb-6 drop-shadow-md logo-float relative z-10"
        />
        <motion.h1
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1, duration: 0.3, ease: smoothEase }}
          className="text-2xl font-extrabold text-slate-800 mb-6 text-center tracking-tight relative z-10"
        >
          تسجيل الدخول للنظام
        </motion.h1>

        <AnimatePresence mode="wait">
          {loginError && (
            <motion.div
              key={loginError}
              initial={{ opacity: 0, y: -8, scale: 0.96, x: 0 }}
              animate={{ opacity: 1, y: 0, scale: 1, x: [0, -6, 6, -4, 4, 0] }}
              exit={{ opacity: 0, y: -6, scale: 0.96 }}
              transition={{ duration: 0.32 }}
              className="bg-red-50/95 text-red-600 p-4 rounded-xl w-full mb-6 text-sm border border-red-200/80 font-bold text-center shadow-sm relative z-10"
            >
              {loginError}
            </motion.div>
          )}
        </AnimatePresence>

        <form onSubmit={handleLogin} className="w-full flex flex-col gap-5 relative z-10">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.12, duration: 0.28, ease: smoothEase }}
          >
            <label className="block text-sm font-bold text-slate-700 mb-2">اسم المستخدم</label>
            <div className="relative group">
              <input
                type="text"
                value={loginUsername}
                onChange={(e) => setLoginUsername(e.target.value)}
                autoComplete="username"
                className="w-full pl-4 pr-12 py-3.5 rounded-xl border border-slate-200/90 focus:outline-none focus:ring-4 focus:ring-blue-500/15 focus:border-blue-500 bg-slate-50/85 focus:bg-white transition-colors duration-150 text-slate-800 font-medium shadow-xs"
                placeholder="أدخل اسم المستخدم"
                required
              />
              <UserSquare2
                className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-blue-600 transition-colors"
                size={20}
              />
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.16, duration: 0.28, ease: smoothEase }}
          >
            <label className="block text-sm font-bold text-slate-700 mb-2">كلمة المرور</label>
            <div className="relative group">
              <input
                type={showLoginPassword ? 'text' : 'password'}
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                autoComplete="current-password"
                className="w-full pl-12 pr-12 py-3.5 rounded-xl border border-slate-200/90 focus:outline-none focus:ring-4 focus:ring-blue-500/15 focus:border-blue-500 bg-slate-50/85 focus:bg-white transition-colors duration-150 text-slate-800 font-medium shadow-xs"
                placeholder="أدخل كلمة المرور"
                required
              />
              <Briefcase
                className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-blue-600 transition-colors"
                size={20}
              />
              <button
                type="button"
                onClick={() => setShowLoginPassword((prev) => !prev)}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-blue-600 focus:outline-none transition-colors cursor-pointer"
              >
                {showLoginPassword ? <EyeOff size={20} /> : <Eye size={20} />}
              </button>
            </div>
          </motion.div>

          <motion.button
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2, duration: 0.28, ease: smoothEase }}
            whileHover={{ y: -2, scale: 1.015 }}
            whileTap={{ scale: 0.98 }}
            type="submit"
            disabled={isLoggingIn}
            className="btn-shimmer group w-full mt-2 bg-gradient-to-l from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold py-3.5 px-4 rounded-xl shadow-lg shadow-blue-600/25 hover:shadow-xl hover:shadow-blue-600/35 transition-all disabled:opacity-70 flex items-center justify-center gap-2 cursor-pointer"
          >
            {isLoggingIn ? (
              'جاري التحقق...'
            ) : (
              <>
                <span>دخول للنظام</span>
                <ArrowLeft size={20} className="transition-transform duration-200 group-hover:-translate-x-1" />
              </>
            )}
          </motion.button>
        </form>
      </motion.div>
    </div>
  );
});
