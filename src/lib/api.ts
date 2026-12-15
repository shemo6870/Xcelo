import { db } from './firebase';
export { db };
import { collection, getDocs, addDoc, updateDoc, deleteDoc, doc, query, where, getDoc, setDoc } from 'firebase/firestore';
import { normalizeArabic } from './arabicUtils';

const usersCol = collection(db, 'users');

export const SYSTEM_ADMIN_LOGIN_OPTION = 'مسؤول النظام';

export interface UserPermissions {
  allCards?: boolean;
  dataCards: string[];
  reportCards: string[];
}

const DEFAULT_USERS = [
  { username: "admin", password: "admin123", role: "admin", complex: "جميع المجمعات" },
  { username: "Masry", password: "Masry127", role: "user", complex: "دار القلم" }
];

const getLocalUsers = () => {
  try {
    const saved = localStorage.getItem('local_users');
    if (saved) return JSON.parse(saved);
  } catch {}
  return DEFAULT_USERS;
};

const saveLocalUsers = (users: any[]) => {
  try {
    localStorage.setItem('local_users', JSON.stringify(users));
  } catch {}
};

export const getUsers = async () => {
  try {
    const snapshot = await getDocs(usersCol);
    if (!snapshot.empty) {
      return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    }
  } catch (err) {
    console.warn('Firestore getUsers failed, using local users:', err);
  }
  return getLocalUsers();
};

let authWarmedUp = false;
export const warmUpAuthConnection = () => {
  if (authWarmedUp) return;
  authWarmedUp = true;
  getDoc(doc(db, 'users', '__warmup__')).catch(() => {});
};

const validateUserComplexBinding = (
  userData: any,
  selectedComplex?: string
): { valid: boolean; error?: string } => {
  const cleanSelected = (selectedComplex || '').trim();
  if (!cleanSelected) {
    return { valid: false, error: 'يرجى اختيار اسم المجمع أو مسؤول النظام أولاً' };
  }

  const userRole = String(userData?.role || '').trim().toLowerCase();
  const userComplex = String(userData?.complex || '').trim();
  const isAdminAccount =
    userRole === 'admin' ||
    normalizeArabic(userComplex) === normalizeArabic('كل المجمعات') ||
    normalizeArabic(userComplex) === normalizeArabic('جميع المجمعات') ||
    normalizeArabic(userComplex) === normalizeArabic(SYSTEM_ADMIN_LOGIN_OPTION);

  if (normalizeArabic(cleanSelected) === normalizeArabic(SYSTEM_ADMIN_LOGIN_OPTION)) {
    if (isAdminAccount) {
      return { valid: true };
    }
    return {
      valid: false,
      error: 'هذا الحساب غير مصرح له بالدخول كمسؤول نظام، يرجى اختيار المجمع المرتبط بحسابك'
    };
  }

  if (isAdminAccount) {
    return {
      valid: false,
      error: 'حساب مسؤول النظام يتم الدخول به عبر اختيار «مسؤول النظام» من القائمة'
    };
  }

  if (normalizeArabic(userComplex) === normalizeArabic(cleanSelected)) {
    return { valid: true };
  }

  return {
    valid: false,
    error: `اسم المستخدم أو كلمة المرور غير مرتبطة بمجمع «${cleanSelected}»`
  };
};

export const loginUser = async (
  username: string,
  password: string,
  selectedComplex?: string
): Promise<any> => {
  const cleanUser = username.trim();
  const cleanPass = password.trim();
  const cleanComplex = (selectedComplex || '').trim();

  if (!cleanComplex) {
    return { success: false, error: 'يرجى اختيار اسم المجمع أو مسؤول النظام أولاً' };
  }

  let credentialMatchedMismatchError: string | null = null;

  try {
    const q = query(usersCol, where("username", "==", cleanUser));
    const snapshot = await getDocs(q);
    if (!snapshot.empty) {
      const passwordMatchedDocs = snapshot.docs
        .map((d) => d.data())
        .filter((data) => data.password === cleanPass || String(data.password || '') === cleanPass);

      for (const data of passwordMatchedDocs) {
        const check = validateUserComplexBinding(data, cleanComplex);
        if (check.valid) {
          return { success: true, ...data };
        }
        credentialMatchedMismatchError = check.error || null;
      }
    }
  } catch (err) {
    console.warn('Firestore login failed, checking local users:', err);
  }

  // Fallback to local users
  const localUsers = getLocalUsers();
  const localMatches = localUsers.filter(
    (u: any) => u.username === cleanUser && String(u.password) === cleanPass
  );
  for (const found of localMatches) {
    const check = validateUserComplexBinding(found, cleanComplex);
    if (check.valid) {
      return { success: true, ...found };
    }
    if (!credentialMatchedMismatchError) {
      credentialMatchedMismatchError = check.error || null;
    }
  }

  if (credentialMatchedMismatchError) {
    return { success: false, error: credentialMatchedMismatchError };
  }

  return { success: false, error: 'اسم المستخدم أو كلمة المرور غير صحيحة' };
};

export const addUser = async (
  username: string,
  password: string,
  role: string,
  complex: string,
  permissions?: UserPermissions
): Promise<any> => {
  const cleanUser = username.trim();
  const localUsers = getLocalUsers();
  if (localUsers.some((u: any) => u.username === cleanUser)) {
    return { success: false, error: 'اسم المستخدم موجود بالفعل' };
  }

  const newUserRecord: Record<string, any> = {
    username: cleanUser,
    password,
    role: role || 'user',
    complex: complex || 'كل المجمعات'
  };
  if (permissions) {
    newUserRecord.permissions = permissions;
  }

  try {
    const q = query(usersCol, where("username", "==", cleanUser));
    const snapshot = await getDocs(q);
    if (!snapshot.empty) {
      return { success: false, error: 'اسم المستخدم موجود بالفعل' };
    }
    await addDoc(usersCol, newUserRecord);
  } catch (err) {
    console.warn('Firestore addUser failed, saving locally:', err);
  }

  localUsers.push(newUserRecord);
  saveLocalUsers(localUsers);
  return { success: true, message: 'تم إضافة المستخدم بنجاح' };
};

export const updateUser = async (
  oldUsername: string,
  newUsername?: string,
  newPassword?: string,
  newComplex?: string,
  newPermissions?: UserPermissions
): Promise<any> => {
  const localUsers = getLocalUsers();
  const idx = localUsers.findIndex((u: any) => u.username === oldUsername);

  if (newUsername && newUsername !== oldUsername) {
    if (localUsers.some((u: any) => u.username === newUsername)) {
      return { success: false, error: 'اسم المستخدم الجديد موجود بالفعل' };
    }
  }

  if (idx !== -1) {
    if (newUsername) localUsers[idx].username = newUsername;
    if (newPassword) localUsers[idx].password = newPassword;
    if (newComplex) localUsers[idx].complex = newComplex;
    if (newPermissions !== undefined) localUsers[idx].permissions = newPermissions;
    saveLocalUsers(localUsers);
  }

  let updatedRemote = false;
  try {
    const q = query(usersCol, where("username", "==", oldUsername));
    const snapshot = await getDocs(q);
    if (!snapshot.empty) {
      const userDoc = snapshot.docs[0];
      const updateData: any = {};
      if (newUsername) updateData.username = newUsername;
      if (newPassword) updateData.password = newPassword;
      if (newComplex) updateData.complex = newComplex;
      if (newPermissions !== undefined) updateData.permissions = newPermissions;
      await updateDoc(doc(db, 'users', userDoc.id), updateData);
      updatedRemote = true;
    }
  } catch (err) {
    console.warn('Firestore updateUser failed, updated locally:', err);
  }

  if (idx === -1 && !updatedRemote) {
    return { success: false, error: 'المستخدم غير موجود' };
  }

  return { success: true, message: 'تم تحديث البيانات بنجاح' };
};

export const deleteUser = async (username: string): Promise<any> => {
  const localUsers = getLocalUsers();
  const filtered = localUsers.filter((u: any) => u.username !== username);
  if (filtered.length === localUsers.length) {
    return { success: false, error: 'المستخدم غير موجود' };
  }
  saveLocalUsers(filtered);

  try {
    const q = query(usersCol, where("username", "==", username));
    const snapshot = await getDocs(q);
    if (!snapshot.empty) {
      await deleteDoc(doc(db, 'users', snapshot.docs[0].id));
    }
  } catch (err) {
    console.warn('Firestore deleteUser failed, deleted locally:', err);
  }

  return { success: true, message: 'تم حذف المستخدم بنجاح' };
};

// Academic Year Scoping Helpers (all legacy/existing data without explicit academicYear belongs to 2026/2027)
export const LEGACY_DEFAULT_ACADEMIC_YEAR = '2026/2027';

export const matchesAcademicYear = (recordYear: string | undefined, selectedYear?: string): boolean => {
  const cleanSelected = (selectedYear || LEGACY_DEFAULT_ACADEMIC_YEAR).trim();
  const cleanRecord = (recordYear || '').trim();
  if (!cleanRecord) {
    return cleanSelected === LEGACY_DEFAULT_ACADEMIC_YEAR;
  }
  return cleanRecord === cleanSelected;
};

export const getYearScopedStorageKey = (baseKey: string, academicYear?: string): string => {
  const cleanYear = (academicYear || LEGACY_DEFAULT_ACADEMIC_YEAR).trim();
  if (!cleanYear || cleanYear === LEGACY_DEFAULT_ACADEMIC_YEAR) {
    return baseKey;
  }
  return `${baseKey}_${cleanYear.replace(/\//g, '-')}`;
};

// التحقق الصارم من مطابقة المجمع لعزل بيانات كل مجمع بشكل مستقل تماماً
export const matchesComplex = (recordComplex: string | undefined, selectedComplex?: string): boolean => {
  const target = (selectedComplex || '').trim();
  if (!target || target === 'كل المجمعات' || target === 'جميع المجمعات') {
    return true;
  }
  const rec = (recordComplex || '').trim();
  if (!rec) {
    // السجلات القديمة التي لا تحمل اسم مجمع تتبع مجمع دار القلم فقط
    return normalizeArabic(target) === normalizeArabic('دار القلم');
  }
  return normalizeArabic(rec) === normalizeArabic(target);
};

export const DEFAULT_SEMESTER = 'الفصل الدراسي الأول';

export const matchesSemester = (recordSemester?: string, selectedSemester?: string): boolean => {
  const target = (selectedSemester || DEFAULT_SEMESTER).trim();
  const rec = (recordSemester || DEFAULT_SEMESTER).trim();
  return normalizeArabic(rec) === normalizeArabic(target);
};

const getExcelDocId = (academicYear?: string, complexName?: string): string => {
  const cleanYear = (academicYear || LEGACY_DEFAULT_ACADEMIC_YEAR).trim();
  const cleanComplex = (complexName || '').trim();
  const isLegacyDefaultComplex =
    !cleanComplex ||
    cleanComplex === 'كل المجمعات' ||
    cleanComplex === 'جميع المجمعات' ||
    normalizeArabic(cleanComplex) === normalizeArabic('دار القلم');

  const baseId = isLegacyDefaultComplex
    ? 'data_xlsx'
    : `data_xlsx_${cleanComplex.replace(/[\/\s]+/g, '_')}`;

  if (!cleanYear || cleanYear === LEGACY_DEFAULT_ACADEMIC_YEAR) {
    return baseId;
  }
  return `${baseId}_${cleanYear.replace(/\//g, '-')}`;
};

// Excel File Management (scoped per complex & academic year)
export const saveExcelToFirestore = async (
  arrayBuffer: ArrayBuffer,
  academicYear?: string,
  complexName?: string
): Promise<any> => {
  let binary = '';
  const bytes = new Uint8Array(arrayBuffer);
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64String = btoa(binary);
  
  await setDoc(doc(db, 'files', getExcelDocId(academicYear, complexName)), {
    content: base64String,
    complexName: (complexName || 'دار القلم').trim(),
    academicYear: (academicYear || LEGACY_DEFAULT_ACADEMIC_YEAR).trim(),
    updatedAt: new Date().toISOString()
  });
  return { success: true };
};

export const loadExcelFromFirestore = async (academicYear?: string, complexName?: string) => {
  const fileDoc = await getDoc(doc(db, 'files', getExcelDocId(academicYear, complexName)));
  if (fileDoc.exists()) {
    const base64String = fileDoc.data().content;
    const binaryString = atob(base64String);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes.buffer;
  }
  return null;
};

// Teacher Records Management
export interface TeacherRecord {
  id?: string;
  complexName?: string;
  academicYear?: string;
  sponsorshipType?: 'على الكفالة' | 'على غير الكفالة' | string;
  jobNum: string;
  name: string;
  nationality: string;
  section: string;
  track?: string;
  stage?: string;
  jobTitle?: string;
  nationalId: string;
  phone: string;
  quota: string;
  qualification: string;
  specialization: string;
  subject: string;
  license: string;
  classera: string;
  email: string;
  iban: string;
  bank: string;
  startDate: string;
  birthDate?: string;
  createdAt?: string;
}

const teachersCol = collection(db, 'teachers');

export const saveTeacherToFirestore = async (teacher: TeacherRecord): Promise<any> => {
  const docRef = await addDoc(teachersCol, {
    ...teacher,
    createdAt: new Date().toISOString()
  });
  return { success: true, id: docRef.id };
};

export const getTeachersFromFirestore = async (): Promise<TeacherRecord[]> => {
  const snapshot = await getDocs(teachersCol);
  return snapshot.docs.map(d => ({ id: d.id, ...d.data() } as TeacherRecord));
};

export const deleteTeacherFromFirestore = async (id: string): Promise<any> => {
  await deleteDoc(doc(db, 'teachers', id));
  return { success: true };
};

export const updateTeacherInFirestore = async (id: string, teacher: Partial<TeacherRecord>): Promise<any> => {
  await updateDoc(doc(db, 'teachers', id), teacher);
  return { success: true };
};

// Administrative Staff Records Management
export interface AdminRecord {
  id?: string;
  complexName?: string;
  academicYear?: string;
  sponsorshipType?: 'على الكفالة' | 'على غير الكفالة' | string;
  jobNum: string;
  name: string;
  nationality: string;
  section: string;
  track?: string;
  stage?: string;
  jobTitle?: string;
  nationalId: string;
  phone: string;
  qualification: string;
  specialization: string;
  license: string;
  email: string;
  iban: string;
  bank: string;
  startDate: string;
  birthDate?: string;
  createdAt?: string;
}

const adminStaffCol = collection(db, 'admin_staff');

export const saveAdminToFirestore = async (admin: AdminRecord): Promise<any> => {
  const docRef = await addDoc(adminStaffCol, {
    ...admin,
    createdAt: new Date().toISOString()
  });
  return { success: true, id: docRef.id };
};

export const getAdminsFromFirestore = async (): Promise<AdminRecord[]> => {
  const snapshot = await getDocs(adminStaffCol);
  return snapshot.docs.map(d => ({ id: d.id, ...d.data() } as AdminRecord));
};

export const deleteAdminFromFirestore = async (id: string): Promise<any> => {
  await deleteDoc(doc(db, 'admin_staff', id));
  return { success: true };
};

export const updateAdminInFirestore = async (id: string, admin: Partial<AdminRecord>): Promise<any> => {
  await updateDoc(doc(db, 'admin_staff', id), admin);
  return { success: true };
};

// Support Staff Records Management (الخدمات المساندة)
export interface SupportStaffRecord {
  id?: string;
  complexName?: string;
  academicYear?: string;
  sponsorshipType?: 'على كفالة الشركة' | 'شركة مشغلة' | string;
  jobNum: string;
  name: string;
  nationality: string;
  section: string;
  stage?: string;
  jobTitle?: string;
  nationalId: string;
  phone: string;
  email: string;
  iban: string;
  bank: string;
  startDate: string;
  birthDate?: string;
  createdAt?: string;
}

const supportStaffCol = collection(db, 'support_staff');

export const saveSupportStaffToFirestore = async (staff: SupportStaffRecord): Promise<any> => {
  const docRef = await addDoc(supportStaffCol, {
    ...staff,
    createdAt: new Date().toISOString()
  });
  return { success: true, id: docRef.id };
};

export const getSupportStaffFromFirestore = async (): Promise<SupportStaffRecord[]> => {
  const snapshot = await getDocs(supportStaffCol);
  return snapshot.docs.map(d => ({ id: d.id, ...d.data() } as SupportStaffRecord));
};

export const deleteSupportStaffFromFirestore = async (id: string): Promise<any> => {
  await deleteDoc(doc(db, 'support_staff', id));
  return { success: true };
};

export const updateSupportStaffInFirestore = async (id: string, staff: Partial<SupportStaffRecord>): Promise<any> => {
  await updateDoc(doc(db, 'support_staff', id), staff);
  return { success: true };
};

// Classes and Students Statistics Management (إحصاء الفصول والطلاب)
export interface ClassStatsRecord {
  id?: string;
  complexName?: string;
  academicYear?: string;
  semester?: string;          // الفصل الدراسي: الفصل الدراسي الأول / الفصل الدراسي الثاني (خاص بإحصاء الطلاب فقط)
  track: string;              // المسار العام: أهلي / دولي / ...
  section: string;            // القسم: بنين / بنات
  stage: string;              // المرحلة: تمهيدي / ابتدائي / متوسط / ثانوي
  grade: string;              // الصف: KG 1 / أول ابتدائي / ...
  classCount: number;         // عدد الفصول (1 إلى 10)
  secondaryTrack?: string;    // مسار المرحلة الثانوية التخصصي: مسار عام / مسار هندسة / مسار صحة وحياة / مسار إدارة
  studentType?: 'بنين' | 'بنات'; // نوع الطلاب (لغير التمهيدي)
  // أعداد الطلاب العامة
  saudiCount: number;         // عدد السعوديين
  nonSaudiCount: number;      // عدد غير السعوديين
  totalStudents: number;      // إجمالي عدد الطلاب في هذا الصف
  // تفصيل أعداد التمهيدي (بنين وبنات وسعودي وغير سعودي)
  kgBoysSaudi?: number;
  kgBoysNonSaudi?: number;
  kgGirlsSaudi?: number;
  kgGirlsNonSaudi?: number;
  createdAt?: string;
  updatedAt?: string;
}

const classStatsCol = collection(db, 'classes_stats');

export const saveClassStatsToFirestore = async (stats: ClassStatsRecord): Promise<any> => {
  const docRef = await addDoc(classStatsCol, sanitizeForFirestore({
    ...stats,
    semester: stats.semester || DEFAULT_SEMESTER,
    createdAt: new Date().toISOString()
  }));
  return { success: true, id: docRef.id };
};

export const getClassStatsFromFirestore = async (): Promise<ClassStatsRecord[]> => {
  const snapshot = await getDocs(classStatsCol);
  return snapshot.docs.map(d => ({ id: d.id, ...d.data() } as ClassStatsRecord));
};

export const deleteClassStatsFromFirestore = async (id: string): Promise<any> => {
  await deleteDoc(doc(db, 'classes_stats', id));
  return { success: true };
};

export const updateClassStatsInFirestore = async (id: string, stats: Partial<ClassStatsRecord>): Promise<any> => {
  await updateDoc(doc(db, 'classes_stats', id), sanitizeForFirestore({
    ...stats,
    updatedAt: new Date().toISOString()
  }));
  return { success: true };
};

// ==========================================
// إدارة طلبات نقل الموظفين بين المجمعات
// ==========================================
export interface TransferRequestRecord {
  id?: string;
  employeeId?: string;
  employeeType: 'teacher' | 'admin' | 'support';
  employeeName: string;
  jobNum?: string;
  jobTitle?: string;
  nationalId?: string;
  fromComplex: string;
  toComplex: string;
  status: 'pending' | 'approved' | 'rejected';
  requestDate: string;
  notes?: string;
  fullData?: any;
  createdAt?: string;
  resolvedAt?: string;
}

// أداة تنقية الكائنات لإزالة أي قيم undefined قبل إرسالها لفايربيس
export const sanitizeForFirestore = <T extends Record<string, any>>(obj: T): any => {
  if (!obj || typeof obj !== 'object') return obj;
  const clean: Record<string, any> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val === undefined) {
      continue;
    } else if (val !== null && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date)) {
      clean[key] = sanitizeForFirestore(val);
    } else if (Array.isArray(val)) {
      clean[key] = val.filter(item => item !== undefined).map(item => 
        (item !== null && typeof item === 'object') ? sanitizeForFirestore(item) : item
      );
    } else {
      clean[key] = val;
    }
  }
  return clean;
};

const transferRequestsCol = collection(db, 'transfer_requests');

export const createTransferRequest = async (req: TransferRequestRecord): Promise<any> => {
  const requestData = sanitizeForFirestore({
    employeeId: req.employeeId || '',
    employeeType: req.employeeType,
    employeeName: req.employeeName,
    jobNum: req.jobNum || '',
    jobTitle: req.jobTitle || '',
    nationalId: req.nationalId || '',
    fromComplex: req.fromComplex,
    toComplex: req.toComplex,
    status: 'pending',
    requestDate: req.requestDate || new Date().toISOString(),
    notes: req.notes || '',
    createdAt: new Date().toISOString()
  });

  const docRef = await addDoc(transferRequestsCol, requestData);
  return { success: true, id: docRef.id };
};

export const getTransferRequestsFromFirestore = async (): Promise<TransferRequestRecord[]> => {
  const snapshot = await getDocs(transferRequestsCol);
  return snapshot.docs.map(d => ({ id: d.id, ...d.data() } as TransferRequestRecord));
};

export const updateTransferRequestStatus = async (
  requestId: string,
  status: 'approved' | 'rejected',
  reqData?: TransferRequestRecord
): Promise<any> => {
  try {
    const docRef = doc(db, 'transfer_requests', requestId);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      await updateDoc(docRef, {
        status,
        resolvedAt: new Date().toISOString()
      });
    } else {
      // إذا لم يكن المستند موجوداً في فايربيس (مثلاً تم إنشاؤه محلياً في وضع عدم الاتصال)، نقوم بحفظه بـ setDoc
      await setDoc(docRef, sanitizeForFirestore({
        ...(reqData || {}),
        status,
        resolvedAt: new Date().toISOString()
      }), { merge: true });
    }
  } catch (err) {
    console.warn('Firestore transfer request update handled with fallback:', err);
  }

  // إذا تمت الموافقة، نقوم بنقل الموظف في جدول/مجموعة الكادر التابع له إلى المجمع المستهدف
  if (status === 'approved' && reqData) {
    const targetComplex = reqData.toComplex;
    const empId = reqData.employeeId;
    if (empId) {
      if (reqData.employeeType === 'teacher') {
        try {
          await updateDoc(doc(db, 'teachers', empId), { complexName: targetComplex });
        } catch (e) {
          console.warn('Could not update teacher complex in firestore:', e);
        }
      } else if (reqData.employeeType === 'admin') {
        try {
          await updateDoc(doc(db, 'admin_staff', empId), { complexName: targetComplex });
        } catch (e) {
          console.warn('Could not update admin complex in firestore:', e);
        }
      } else if (reqData.employeeType === 'support') {
        try {
          await updateDoc(doc(db, 'support_staff', empId), { complexName: targetComplex });
        } catch (e) {
          console.warn('Could not update support staff complex in firestore:', e);
        }
      }
    }
  }

  return { success: true };
};

// ==========================================
// إعدادات الإسنادات وتوزيع الحصص اليومية
// ==========================================
export interface TimetableDailyPeriodsRecord {
  id?: string;
  complexName: string;
  academicYear: string;
  stage?: string;
  days: Record<string, boolean>;
  rows: Array<{
    id: string;
    gradeName: string;
    periods: Record<string, number | ''>;
    planPeriods: number;
  }>;
  updatedAt?: string;
}

export const saveDailyPeriodsToFirestore = async (record: TimetableDailyPeriodsRecord): Promise<any> => {
  const stagePart = record.stage ? `_${record.stage}` : '';
  const docId = `${record.complexName}_${record.academicYear}${stagePart}`.replace(/\//g, '-').replace(/\s+/g, '_');
  const docRef = doc(db, 'timetable_daily_periods', docId);
  await setDoc(docRef, sanitizeForFirestore({
    ...record,
    updatedAt: new Date().toISOString()
  }), { merge: true });
  return { success: true, id: docId };
};

export const getDailyPeriodsFromFirestore = async (complexName: string, academicYear: string, stage?: string): Promise<TimetableDailyPeriodsRecord | null> => {
  try {
    const stagePart = stage ? `_${stage}` : '';
    const docId = `${complexName}_${academicYear}${stagePart}`.replace(/\//g, '-').replace(/\s+/g, '_');
    const docRef = doc(db, 'timetable_daily_periods', docId);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      return { id: snap.id, ...snap.data() } as TimetableDailyPeriodsRecord;
    }
    return null;
  } catch (e) {
    console.warn('Error fetching daily periods:', e);
    return null;
  }
};

export const saveSubjectQuotaToFirestore = async (
  key: string,
  subjects: Array<{ id: string; name: string; periods: number; notes?: string }>
): Promise<any> => {
  try {
    const cleanKey = key.replace(/\//g, '-').replace(/\s+/g, '_');
    const docRef = doc(db, 'subject_quotas', cleanKey);
    await setDoc(docRef, sanitizeForFirestore({
      subjects,
      updatedAt: new Date().toISOString()
    }), { merge: true });
    return { success: true };
  } catch (e) {
    console.warn('Error saving subject quota to firestore:', e);
    return { success: false };
  }
};

export const getSubjectQuotaFromFirestore = async (
  key: string
): Promise<Array<{ id: string; name: string; periods: number; notes?: string }> | null> => {
  try {
    const cleanKey = key.replace(/\//g, '-').replace(/\s+/g, '_');
    const docRef = doc(db, 'subject_quotas', cleanKey);
    const snap = await getDoc(docRef);
    if (snap.exists() && Array.isArray(snap.data()?.subjects)) {
      return snap.data()?.subjects;
    }
    return null;
  } catch (e) {
    return null;
  }
};

export const saveMinistryPlanToFirestore = async (
  key: string,
  records: Array<{ id: string; section: string; stage: string; grade: string; subject: string; periods: number }>
): Promise<any> => {
  try {
    const cleanKey = key.replace(/\//g, '-').replace(/\s+/g, '_');
    const docRef = doc(db, 'ministry_plans', cleanKey);
    await setDoc(docRef, sanitizeForFirestore({
      records,
      updatedAt: new Date().toISOString()
    }), { merge: true });
    return { success: true };
  } catch (e) {
    console.warn('Error saving ministry plan to firestore:', e);
    return { success: false };
  }
};

export const getMinistryPlanFromFirestore = async (
  key: string
): Promise<Array<{ id: string; section: string; stage: string; grade: string; subject: string; periods: number }> | null> => {
  try {
    const cleanKey = key.replace(/\//g, '-').replace(/\s+/g, '_');
    const docRef = doc(db, 'ministry_plans', cleanKey);
    const snap = await getDoc(docRef);
    if (snap.exists() && Array.isArray(snap.data()?.records)) {
      return snap.data()?.records;
    }
    return null;
  } catch (e) {
    return null;
  }
};

export const saveDailyTeacherRowsToFirestore = async (
  key: string,
  rows: any[]
): Promise<any> => {
  try {
    const cleanKey = key.replace(/\//g, '-').replace(/\s+/g, '_');
    const docRef = doc(db, 'daily_teacher_periods', cleanKey);
    await setDoc(docRef, sanitizeForFirestore({
      rows,
      updatedAt: new Date().toISOString()
    }), { merge: true });
    return { success: true };
  } catch (e) {
    console.warn('Error saving daily teacher rows to firestore:', e);
    return { success: false };
  }
};

export const getDailyTeacherRowsFromFirestore = async (
  key: string
): Promise<any[] | null> => {
  try {
    const cleanKey = key.replace(/\//g, '-').replace(/\s+/g, '_');
    const docRef = doc(db, 'daily_teacher_periods', cleanKey);
    const snap = await getDoc(docRef);
    if (snap.exists() && Array.isArray(snap.data()?.rows)) {
      return snap.data()?.rows;
    }
    return null;
  } catch (e) {
    return null;
  }
};

export const getAllStaffTeachers = async (
  complexName?: string,
  academicYear?: string
): Promise<TeacherRecord[]> => {
  const targetYear = (academicYear || LEGACY_DEFAULT_ACADEMIC_YEAR).trim();
  const storageKey = getYearScopedStorageKey('registered_teachers_fresh_v1', targetYear);

  let localList: TeacherRecord[] = [];
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        localList = parsed.filter(t => t && matchesAcademicYear(t.academicYear, targetYear));
      }
    }
  } catch {}

  try {
    const fsList = await getTeachersFromFirestore();
    const map = new Map<string, TeacherRecord>();
    const makeTeacherKey = (t: TeacherRecord) => {
      const cpx = (t.complexName || 'دار القلم').trim();
      const ident = t.id || (t.jobNum ? String(t.jobNum).trim() : '') || (t.name ? String(t.name).trim() : '');
      return ident ? `${cpx}::${ident}` : '';
    };
    localList.forEach(t => {
      const key = makeTeacherKey(t);
      if (key) map.set(key, t);
    });
    fsList
      .filter(t => t && matchesAcademicYear(t.academicYear, targetYear))
      .forEach(t => {
        const key = makeTeacherKey(t);
        if (key) map.set(key, { ...t, id: t.id });
      });
    const merged = Array.from(map.values());
    return merged.filter(t => matchesComplex(t.complexName, complexName));
  } catch (err) {
    return localList.filter(t => matchesComplex(t.complexName, complexName));
  }
};

export const getAllClassStatsForYear = async (
  complexName?: string,
  academicYear?: string,
  semester?: string
): Promise<ClassStatsRecord[]> => {
  const targetYear = (academicYear || LEGACY_DEFAULT_ACADEMIC_YEAR).trim();
  const storageKey = getYearScopedStorageKey('registered_classes_stats_v1', targetYear);

  let localList: ClassStatsRecord[] = [];
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        localList = parsed.filter(r => r && matchesAcademicYear(r.academicYear, targetYear));
      }
    }
  } catch {}

  const makeKey = (r: ClassStatsRecord) =>
    r.id || `${r.complexName || 'دار القلم'}_${r.semester || DEFAULT_SEMESTER}_${r.track || ''}_${r.section || ''}_${r.stage || ''}_${r.grade || ''}_${r.secondaryTrack || ''}`;

  const deduplicateLatestSemester = (list: ClassStatsRecord[]): ClassStatsRecord[] => {
    const byGrade = new Map<string, ClassStatsRecord>();
    // نمر على الفصل الأول أولاً ثم الفصل الثاني بحيث يعتمد العدد الأحدث لكل صف بدون تكرار أو مضاعفة
    const sem1 = list.filter(r => matchesSemester(r.semester, 'الفصل الدراسي الأول'));
    const sem2 = list.filter(r => matchesSemester(r.semester, 'الفصل الدراسي الثاني'));
    const gradeKey = (r: ClassStatsRecord) =>
      `${(r.complexName || 'دار القلم').trim()}_${(r.track || '').trim()}_${(r.section || '').trim()}_${(r.stage || '').trim()}_${(r.grade || '').trim()}_${(r.secondaryTrack || '').trim()}`;
    sem1.forEach(r => byGrade.set(gradeKey(r), r));
    sem2.forEach(r => byGrade.set(gradeKey(r), r));
    return Array.from(byGrade.values());
  };

  try {
    const fsList = await getClassStatsFromFirestore();
    const map = new Map<string, ClassStatsRecord>();
    localList.forEach(r => {
      if (r && matchesAcademicYear(r.academicYear, targetYear)) {
        map.set(makeKey(r), r);
      }
    });
    fsList
      .filter(r => r && matchesAcademicYear(r.academicYear, targetYear))
      .forEach(r => {
        map.set(makeKey(r), { ...r, id: r.id });
      });

    const merged = Array.from(map.values()).filter(r => matchesComplex(r.complexName, complexName));
    return semester
      ? merged.filter(r => matchesSemester(r.semester, semester))
      : deduplicateLatestSemester(merged);
  } catch (err) {
    const filtered = localList.filter(r => matchesComplex(r.complexName, complexName));
    return semester
      ? filtered.filter(r => matchesSemester(r.semester, semester))
      : deduplicateLatestSemester(filtered);
  }
};

export const getAllStaffAdmins = async (
  complexName?: string,
  academicYear?: string
): Promise<AdminRecord[]> => {
  const targetYear = (academicYear || LEGACY_DEFAULT_ACADEMIC_YEAR).trim();
  const storageKey = getYearScopedStorageKey('registered_admins_fresh_v1', targetYear);

  let localList: AdminRecord[] = [];
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        localList = parsed.filter(a => a && matchesAcademicYear(a.academicYear, targetYear));
      }
    }
  } catch {}

  try {
    const fsList = await getAdminsFromFirestore();
    const map = new Map<string, AdminRecord>();
    const makeAdminKey = (a: AdminRecord) => {
      const cpx = (a.complexName || 'دار القلم').trim();
      const ident = a.id || (a.jobNum ? String(a.jobNum).trim() : '') || (a.name ? String(a.name).trim() : '');
      return ident ? `${cpx}::${ident}` : '';
    };
    localList.forEach(a => {
      const key = makeAdminKey(a);
      if (key) map.set(key, a);
    });
    fsList
      .filter(a => a && matchesAcademicYear(a.academicYear, targetYear))
      .forEach(a => {
        const key = makeAdminKey(a);
        if (key) map.set(key, { ...a, id: a.id });
      });
    const merged = Array.from(map.values());
    return merged.filter(a => matchesComplex(a.complexName, complexName));
  } catch (err) {
    return localList.filter(a => matchesComplex(a.complexName, complexName));
  }
};








