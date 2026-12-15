import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { UserSquare2, Briefcase, Eye, EyeOff, ArrowLeft, Building2, ShieldCheck, ChevronDown } from 'lucide-react';
import { loginUser, warmUpAuthConnection, SYSTEM_ADMIN_LOGIN_OPTION, UserPermissions } from '../lib/api';
import { AmbientBackdrop, smoothEase } from './MotionEffects';

const DEFAULT_COMPLEXES_LIST = [
  'دار القلم', 'رائدة السلام', 'رحاب المعرفة', 'أضواء الرياض النهضة',
  'أضواء الرياض القادسية', 'المدينة الأكاديمية', 'أسراري', 'السفراء',
  'دار البرائة', 'أجيال ينبع', 'نبع المعرفة', 'منارات ينبع',
  'دار الثقافة', 'نبع المواهب', 'العزيزية بالخبر'
];

interface LoginScreenProps {
  onLoginSuccess: (userData: { username: string; role: string; complex?: string; permissions?: UserPermissions }) => void;
  complexesList?: string[];
  complexLogos?: Record<string, string>;
}

export const LoginScreen: React.FC<LoginScreenProps> = React.memo(({
  onLoginSuccess,
  complexesList = DEFAULT_COMPLEXES_LIST,
  complexLogos = {},
}) => {
  const [selectedComplex, setSelectedComplex] = useState('');
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // تهيئة اتصال قاعدة البيانات بالخلفية فور فتح صفحة الدخول لتسريع التحقق عند الضغط على زر الدخول
  useEffect(() => {
    warmUpAuthConnection();
  }, []);

  const currentLogo =
    selectedComplex && selectedComplex !== SYSTEM_ADMIN_LOGIN_OPTION && complexLogos[selectedComplex]
      ? complexLogos[selectedComplex]
      : '/1000099843-removebg-preview.png';

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoggingIn) return;
    if (!selectedComplex) {
      setLoginError('يرجى اختيار اسم المجمع أو مسؤول النظام أولاً');
      return;
    }
    setIsLoggingIn(true);
    setLoginError('');
    try {
      const data = await loginUser(loginUsername, loginPassword, selectedComplex);
      if (data.success) {
        onLoginSuccess({
          username: data.username,
          role: data.role,
          complex: data.complex,
          permissions: data.permissions,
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

  const isAdminSelected = selectedComplex === SYSTEM_ADMIN_LOGIN_OPTION;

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
          key={currentLogo}
          initial={{ opacity: 0, scale: 0.9, y: -8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ delay: 0.05, type: 'spring', stiffness: 280, damping: 22 }}
          src={currentLogo}
          alt={selectedComplex || 'التنمية المتكاملة'}
          className="h-32 object-contain mb-5 drop-shadow-md logo-float relative z-10"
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
              className="bg-red-50/95 text-red-600 p-4 rounded-xl w-full mb-5 text-sm border border-red-200/80 font-bold text-center shadow-sm relative z-10"
            >
              {loginError}
            </motion.div>
          )}
        </AnimatePresence>

        <form onSubmit={handleLogin} className="w-full flex flex-col gap-5 relative z-10">
          {/* اختيار اسم المجمع أو مسؤول النظام قبل اسم المستخدم وكلمة المرور */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1, duration: 0.28, ease: smoothEase }}
          >
            <div className="flex items-center justify-between mb-2">
              <label className="block text-sm font-bold text-slate-700">اسم المجمع</label>
              {isAdminSelected && (
                <span className="text-xs font-extrabold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 rounded-lg">
                  الأدمن
                </span>
              )}
            </div>
            <div className="relative group">
              <select
                value={selectedComplex}
                onChange={(e) => {
                  setSelectedComplex(e.target.value);
                  setLoginError('');
                }}
                required
                className="w-full appearance-none pl-10 pr-12 py-3.5 rounded-xl border border-slate-200/90 focus:outline-none focus:ring-4 focus:ring-blue-500/15 focus:border-blue-500 bg-slate-50/85 focus:bg-white transition-colors duration-150 text-slate-800 font-bold shadow-xs cursor-pointer"
              >
                <option value="">-- اختر اسم المجمع --</option>
                <option value={SYSTEM_ADMIN_LOGIN_OPTION}>{SYSTEM_ADMIN_LOGIN_OPTION}</option>
                {complexesList.map((complex) => (
                  <option key={complex} value={complex}>
                    {complex}
                  </option>
                ))}
              </select>
              {isAdminSelected ? (
                <ShieldCheck
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-indigo-600 transition-colors pointer-events-none"
                  size={20}
                />
              ) : (
                <Building2
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-blue-600 transition-colors pointer-events-none"
                  size={20}
                />
              )}
              <ChevronDown
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-blue-600 transition-colors pointer-events-none"
                size={18}
              />
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.14, duration: 0.28, ease: smoothEase }}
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
            transition={{ delay: 0.18, duration: 0.28, ease: smoothEase }}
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
            transition={{ delay: 0.22, duration: 0.28, ease: smoothEase }}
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
