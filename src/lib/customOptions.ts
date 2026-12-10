import { db } from './firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';

// قائمة المجمعات التعليمية المعتمدة
export const COMPLEXES_LIST = [
  'دار القلم',
  'رائدة السلام',
  'رحاب المعرفة',
  'أضواء الرياض النهضة',
  'أضواء الرياض القادسية',
  'المدينة الأكاديمية',
  'أسراري',
  'السفراء',
  'دار البرائة',
  'أجيال ينبع',
  'نبع المعرفة',
  'منارات ينبع',
  'دار الثقافة',
  'نبع المواهب',
  'العزيزية بالخبر'
];

// خيارات التبعية والكفالة في الخدمات المساندة
export const DEFAULT_SUPPORT_SPONSORSHIP_OPTIONS = [
  'على كفالة الشركة',
  'شركة مشغلة'
];

// 1. الجنسيات الافتراضية (مشتركة لكافة الكوادر)
export const DEFAULT_NATIONALITIES = [
  'سعودي',
  'سعودية',
  'مصري',
  'مصرية',
  'أردني',
  'أردنية',
  'سوري',
  'سورية',
  'سوداني',
  'سودانية',
  'يمني',
  'يمنية',
  'هندي',
  'باكستاني',
  'بنجلاديشي',
  'نيبالي',
  'فلبيني'
];

// 2. الأقسام الموحدة في كافة البطاقات
export const DEFAULT_UNIFIED_SECTIONS = [
  'إدارة مجمع',
  'خدمات مساندة',
  'بنين',
  'بنات',
  'قبول وتسجيل'
];
export const DEFAULT_TEACHER_SECTIONS = DEFAULT_UNIFIED_SECTIONS;
export const DEFAULT_ADMIN_SECTIONS = DEFAULT_UNIFIED_SECTIONS;
export const DEFAULT_SUPPORT_SECTIONS = DEFAULT_UNIFIED_SECTIONS;

// 2.5 المسارات (مشتركة بين الكوادر والبطاقات مع إدارة للأدمن)
export const DEFAULT_TRACKS = [
  'مسار أهلي',
  'مسار دولي',
  'دبلومة أمريكية',
  'مسار نون',
  'مسار مصري',
  'مسار فرنسي',
  'مسار عالمي',
  'تربية خاصة',
  'تحفيظ قرآن'
];

// مسارات المرحلة الثانوية التخصصية
export const DEFAULT_SECONDARY_TRACKS = [
  'مسار عام',
  'مسار علوم الحاسب والهندسة',
  'مسار الصحة والحياة',
  'مسار إدارة الأعمال',
  'مسار هندسة',
  'مسار صحة وحياة',
  'مسار إدارة'
];

// مسارات التربية الخاصة (اضطراب طيف التوحد، التربية الفكرية، تعدد الإعاقات)
export const DEFAULT_SPECIAL_ED_TRACKS = [
  'اضطراب طيف التوحد',
  'التربية الفكرية',
  'تعدد الإعاقات'
];

// أقسام إحصاء الطلاب (موحدة مع كل البطاقات)
export const DEFAULT_STUDENT_SECTIONS = DEFAULT_UNIFIED_SECTIONS;

// المراحل الموحدة في كل البطاقات
export const DEFAULT_UNIFIED_STAGES = [
  'تمهيدي',
  'ابتدائي',
  'متوسط',
  'ثانوي',
  'جميع المراحل'
];

// فلترة خيارات المرحلة حسب القسم: عند اختيار القسم "بنين" لا تظهر مرحلة "تمهيدي" لأن البنين لا يوجد فيه التمهيدي
export const filterStagesBySection = (stages: string[], sectionName: string): string[] => {
  const sec = (sectionName || '').trim();
  if (sec.includes('بنين') && !sec.includes('بنات')) {
    return stages.filter((st) => !(st || '').includes('تمهيدي'));
  }
  return stages;
};

export const DEFAULT_BOYS_STAGES = DEFAULT_UNIFIED_STAGES.filter((st) => !st.includes('تمهيدي'));
export const DEFAULT_GIRLS_STAGES = DEFAULT_UNIFIED_STAGES;

// صفوف كل مرحلة
export const DEFAULT_KG_GRADES = [
  'KG1',
  'KG2',
  'KG3'
];

export const DEFAULT_PRIMARY_GRADES = [
  'أول ابتدائي',
  'ثاني ابتدائي',
  'ثالث ابتدائي',
  'رابع ابتدائي',
  'خامس ابتدائي',
  'سادس ابتدائي'
];

export const DEFAULT_MIDDLE_GRADES = [
  'أول متوسط',
  'ثاني متوسط',
  'ثالث متوسط'
];

export const DEFAULT_SECONDARY_GRADES = [
  'أول ثانوي',
  'ثاني ثانوي',
  'ثالث ثانوي'
];

// عدد الفصول (1 إلى 10)
export const DEFAULT_CLASS_COUNTS = [
  '1', '2', '3', '4', '5', '6', '7', '8', '9', '10'
];

// خيارات الفصول (الشعب) في شاشة العلاقات التدريسية
export const DEFAULT_CLASSROOMS = [
  'فصل 1', 'فصل 2', 'فصل 3', 'فصل 4', 'فصل 5',
  'فصل 6', 'فصل 7', 'فصل 8', 'فصل 9', 'فصل 10'
];

// 3. المراحل (موحدة في جميع البطاقات بدون إدارة المجمع)
export const DEFAULT_TEACHER_STAGES = DEFAULT_UNIFIED_STAGES;
export const DEFAULT_ADMIN_STAGES = DEFAULT_UNIFIED_STAGES;
export const DEFAULT_SUPPORT_STAGES = DEFAULT_UNIFIED_STAGES;

// 4. الوظائف
export const DEFAULT_TEACHER_JOBS = [
  'معلم',
  'معلمة',
  'معلم صف',
  'معلم مادة',
  'رائد نشاط',
  'موجه طلابي',
  'محضر مختبر',
  'أمين مصادر تعلم',
  'مشرف تربوي مقيم',
  'أخرى'
];

export const DEFAULT_ADMIN_JOBS = [
  'مدير مجمع',
  'مدير مدرسة',
  'وكيل شؤون تعليمية',
  'وكيل شؤون مدرسية',
  'وكيل شؤون طلاب',
  'موجه طلابي',
  'سكرتير',
  'مراقب',
  'محاسب',
  'مسؤول موارد بشرية',
  'موظف إداري',
  'أمين مستودع',
  'مشرف مقيم',
  'أخرى'
];

export const DEFAULT_SUPPORT_JOBS = [
  'سائق',
  'عامل',
  'عاملة',
  'فني'
];

// 5. نصاب الحصص (1 إلى 35)
export const DEFAULT_QUOTAS = Array.from({ length: 35 }, (_, i) => String(i + 1));

// 6. المؤهلات
export const DEFAULT_TEACHER_QUALIFICATIONS = [
  'بكالوريوس',
  'بكالوريوس تربية',
  'بكالوريوس علوم وتربية',
  'بكالوريوس خدمة اجتماعية',
  'بكالوريوس تربية رياضية',
  'بكالوريوس تربية نوعية',
  'بكالوريوس دار علوم',
  'ليسانس آداب',
  'ليسانس آداب وتربية',
  'ليسانس أزهر',
  'ماجستير',
  'دكتوراه',
  'دبلوم',
  'دبلوم عالي'
];

export const DEFAULT_ADMIN_QUALIFICATIONS = [
  'بكالوريوس',
  'بكالوريوس تربية',
  'بكالوريوس علوم وتربية',
  'بكالوريوس خدمة اجتماعية',
  'بكالوريوس إدارة أعمال',
  'بكالوريوس محاسبة',
  'بكالوريوس نظم معلومات',
  'بكالوريوس لغة عربية',
  'بكالوريوس لغة إنجليزية',
  'ليسانس آداب',
  'ماجستير',
  'دكتوراه',
  'دبلوم',
  'دبلوم عالي',
  'ثانوية عامة'
];

// 7. التخصصات
export const DEFAULT_TEACHER_SPECIALIZATIONS = [
  'رياضيات',
  'لغة عربية',
  'لغة إنجليزية',
  'علوم',
  'فيزياء',
  'كيمياء',
  'أحياء',
  'تربية إسلامية',
  'دراسات اجتماعية',
  'مهارات رقمية / حاسب آلي',
  'تربية بدنية',
  'تربية فنية',
  'صفوف أولية',
  'رياض أطفال',
  'علم نفس',
  'علم اجتماع',
  'تاريخ',
  'جغرافيا',
  'صعوبات تعلم',
  'موهوبين'
];

export const DEFAULT_ADMIN_SPECIALIZATIONS = [
  'إدارة أعمال / إدارة عامة',
  'محاسبة ومالية',
  'موارد بشرية',
  'تقنية معلومات وحاسب آلي',
  'خدمة اجتماعية وعلم اجتماع',
  'علم نفس وتوجيه طلابي',
  'شؤون تعليمية ومدرسية',
  'لغة عربية',
  'لغة إنجليزية',
  'رياضيات وإحصاء',
  'إدارة مكتبية وسكرتارية',
  'أخرى'
];

// 8. مواد التدريس (للكادر التعليمي)
export const DEFAULT_SUBJECTS = [
  'رياضيات',
  'لغة عربية',
  'لغة إنجليزية',
  'علوم',
  'فيزياء',
  'كيمياء',
  'أحياء',
  'دراسات إسلامية',
  'قرآن كريم',
  'توحيد',
  'فقه',
  'حديث',
  'تفسير',
  'دراسات اجتماعية',
  'مهارات رقمية / حاسب آلي',
  'تربية بدنية والدفاع عن النفس',
  'تربية فنية',
  'تفكير ناقد',
  'علم البيئة',
  'مهارات حياتية وأسرية',
  'علم البيانات',
  'إنترنت الأشياء',
  'الهندسة',
  'الذكاء الاصطناعي',
  'الأمن السيبراني',
  'هندسة البرمجيات',
  'التصميم الهندسي',
  'علوم الأرض والفضاء',
  'الدراسات الأدبية',
  'مشروع التخرج',
  'مبادئ العلوم الصحية',
  'الرعاية الصحية',
  'أنظمة جسم الإنسان',
  'الإحصاء',
  'الدراسات اللغوية',
  'الدراسات النفسية والاجتماعية',
  'الدراسات البلاغية والنقدية',
  'صناعة القرار في الأعمال',
  'مقدمة في الأعمال',
  'مبادئ الاقتصاد',
  'الإدارة المالية',
  'مبادئ الإدارة',
  'إدارة الفعاليات',
  'تخطيط الحملات التسويقية',
  'السكرتارية والإدارة المكتبية',
  'مبادئ القانون',
  'تطبيقات في القانون',
  'المواطنة الرقمية',
  'التاريخ',
  'الجغرافيا',
  'الفنون',
  'اللياقة والثقافة الصحية',
  'البحث ومصادر المعلومات',
  'لغة فرنسية',
  'لغة صينية',
  'مجال التواصل',
  'المجال الأكاديمي',
  'مجال المهارات الحياتية',
  'مجال التربية البدنية والدفاع عن النفس',
  'مجال الفنون',
  'مجال المهارات الرقمية',
  'مجال المهارات المهنية',
  'المهارات المهنية',
  'القرآن الكريم والدراسات الإسلامية',
  'النشاط والتدريب المهني',
  'النشاط',
  'صفوف أولية',
  'رياض أطفال'
];

// 9. الرخصة المهنية
export const DEFAULT_LICENSES = [
  'لا يوجد',
  'معلم ممارس',
  'قيادة مدرسية',
  'معلم خبير'
];

// 10. مستويات كلاسيرا
export const DEFAULT_CLASSERA_LEVELS = [
  'ممارس',
  'متقدم',
  'خبير',
  'محترف',
  'غير محدد'
];

// 11. البنوك الافتراضية (مشتركة لكافة الكوادر)
export const DEFAULT_BANKS = [
  'مصرف الراجحي',
  'البنك الأهلي السعودي (SNB)',
  'مصرف الإنماء',
  'بنك الرياض',
  'بنك البلاد',
  'البنك العربي الوطني (ANB)',
  'بنك الجزيرة',
  'البنك السعودي الأول (SAB)',
  'البنك السعودي الفرنسي (BSF)',
  'البنك السعودي للاستثمار (SAIB)',
  'بنك الخليج الدولي',
  'بنك دبي الإسلامي'
];

// دوال إدارة التخزين المحلي والمزامنة مع فايربيس
export const loadCustomOptions = (key: string, fallback: string[]): string[] => {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (e) {
    console.warn(`Error reading localStorage for ${key}:`, e);
  }
  return fallback;
};

export const saveCustomOptions = (key: string, options: string[]): void => {
  try {
    localStorage.setItem(key, JSON.stringify(options));
  } catch (e) {
    console.warn(`Error saving localStorage for ${key}:`, e);
  }

  // حفظ في فايربيس للتزامن بين مختلف الأجهزة والمتصفحات
  try {
    setDoc(doc(db, 'system_options', key), {
      options,
      updatedAt: new Date().toISOString()
    }).catch(err => {
      console.warn(`Firestore option sync notice for ${key}:`, err);
    });
  } catch (e) {
    console.warn(e);
  }
};

export const fetchCustomOptionsFromFirestore = async (key: string, fallback: string[]): Promise<string[]> => {
  try {
    const snap = await getDoc(doc(db, 'system_options', key));
    if (snap.exists()) {
      const data = snap.data();
      if (Array.isArray(data?.options) && data.options.length > 0) {
        localStorage.setItem(key, JSON.stringify(data.options));
        return data.options;
      }
    }
  } catch (e) {
    console.warn(`Firestore option fetch notice for ${key}:`, e);
  }
  return loadCustomOptions(key, fallback);
};

// مزامنة نصاب المعلم تلقائياً بين العلاقات التدريسية وبطاقة بيانات الكادر التعليمي (مخصص لكل عام دراسي)
export const SYNCED_TEACHER_QUOTAS_KEY = 'synced_teacher_quotas_map_v1';

const getSyncedQuotasKeyForYear = (academicYear?: string): string => {
  const cleanYear = (academicYear || '2026/2027').trim();
  if (!cleanYear || cleanYear === '2026/2027') {
    return SYNCED_TEACHER_QUOTAS_KEY;
  }
  return `${SYNCED_TEACHER_QUOTAS_KEY}_${cleanYear.replace(/\//g, '-')}`;
};

export const getSyncedTeacherQuotasMap = (academicYear?: string): Record<string, string> => {
  try {
    const raw = localStorage.getItem(getSyncedQuotasKeyForYear(academicYear));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return parsed;
      }
    }
  } catch {}
  return {};
};

export const saveSyncedTeacherQuotaLocal = (
  teacherName: string,
  quota: string | number,
  academicYear?: string
): void => {
  const cleanName = (teacherName || '').trim();
  if (!cleanName) return;
  try {
    const key = getSyncedQuotasKeyForYear(academicYear);
    const current = getSyncedTeacherQuotasMap(academicYear);
    current[cleanName] = String(quota);
    localStorage.setItem(key, JSON.stringify(current));
  } catch {}
};

