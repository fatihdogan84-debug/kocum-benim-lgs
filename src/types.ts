export type UserRole = 'student' | 'coach';

export type ThemeId =
  | 'minimal-light'
  | 'deep-space'
  | 'forest-focus'
  | 'dynamic-academy';

export type NavTab =
  | 'dashboard'
  | 'study-log'
  | 'planner'
  | 'written-exams'
  | 'mock-exams'
  | 'arsenal'
  | 'ai-coach'
  | 'settings';

export type StudyType =
  | 'Test / Soru Çözümü'
  | 'Yazılı Hazırlık / Açık Uçlu'
  | 'Konu Tekrarı';

export type Subject =
  | 'Matematik'
  | 'Türkçe'
  | 'Fen Bilimleri'
  | 'Sosyal Bilgiler / İnkılap'
  | 'Din Kültürü'
  | 'İngilizce'
  | 'Almanca'
  | 'Paragraf/Mantık'
  | 'Diğer';

export type MockBranch =
  | 'Türkçe'
  | 'Matematik'
  | 'Fen Bilimleri'
  | 'İnkılap / Sosyal'
  | 'Din Kültürü'
  | 'İngilizce';

export type ErrorRootCause =
  | 'Bilgi Eksiği'
  | 'Okuma / Paragraf Hatası'
  | 'İşlem / Dikkat Hatası'
  | 'Yeni Nesil Yorum'
  | 'Süre Yetmedi';

export type ExamPriority = 'Yüksek' | 'Orta' | 'Normal';
export type ExamTerm = '1. Dönem' | '2. Dönem';

export type DayOfWeekKey =
  | 'Pazartesi'
  | 'Salı'
  | 'Çarşamba'
  | 'Perşembe'
  | 'Cuma'
  | 'Cumartesi'
  | 'Pazar';

export interface Season {
  id: string;
  name: string;
  subtitle: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
}

export interface StudyLog {
  id: string;
  date: string; // YYYY-MM-DD
  studyType: StudyType;
  subject: Subject;
  topic: string;
  durationMinutes: number;
  totalQuestions: number;
  correct: number;
  wrong: number;
  blank: number;
  errorCauses: ErrorRootCause[];
  lessonsLearned?: string[];
  lessonLearned?: string;
  note?: string;
  createdBy: UserRole;
  createdAt: string;
  updatedAt?: string;
}

export interface ReadingLog {
  id: string;
  date: string; // YYYY-MM-DD
  bookTitle: string;
  pages: number;
  durationMinutes: number;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface PlannerTask {
  id: string;
  title: string;
  subject: Subject;
  day: DayOfWeekKey | 'pool';
  estimatedMinutes?: number;
  targetQuestions?: number;
  completed: boolean;
  isWrittenExamPrep?: boolean;
  linkedExamId?: string;
  linkedStepId?: string;
  createdBy: UserRole;
  updatedAt?: string;
}

export interface WrittenExamStep {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  completed: boolean;
}

export interface WrittenExam {
  id: string;
  subject: Subject;
  examName: string;
  date: string; // YYYY-MM-DD
  term: ExamTerm;
  topics: string[];
  priority: ExamPriority;
  targetGrade: number;
  actualGrade?: number | null;
  steps: WrittenExamStep[];
  updatedAt?: string;
}

export interface MockBranchResult {
  branch: MockBranch;
  correct: number;
  wrong: number;
  blank: number;
  durationMinutes?: number;
}

export interface MockExam {
  id: string;
  name: string;
  date: string; // YYYY-MM-DD
  totalDurationMinutes: number;
  branches: MockBranchResult[];
  errorCauseCounts: Partial<Record<ErrorRootCause, number>>;
  notes?: string;
  applyThreeWrongPenalty?: boolean;
  updatedAt?: string;
}

export interface DailyFocusItem {
  id: string;
  text: string;
  completed: boolean;
}

export interface DailyCheckIn {
  date: string; // YYYY-MM-DD
  energyLevel: number; // 1-5
  focusItems: DailyFocusItem[];
  updatedAt?: string;
}

export interface CoachObservation {
  id: string;
  date: string; // YYYY-MM-DD
  category: 'Hız & Strateji' | 'Yazılı Hazırlık' | 'Motivasyon & Denge' | 'Hata Analizi';
  note: string;
  updatedAt?: string;
}

export interface VisionBoard {
  targetSchools: string[];
  visionNote: string;
  targetPercentile?: string;
}

export type DashboardCardOrder = 'motivation-first' | 'vision-first';

export interface WeeklyGoals {
  totalMinutes: number;
  totalQuestions: number;
  readingPages: number;
  subjectTargets: Partial<Record<Subject, { minutes: number; questions: number }>>;
}

export interface AppSettings {
  theme: ThemeId;
  lgsDate: string; // 2028-06-11
  seasons: Season[];
  paceTargets: Record<Subject, number>; // target minutes per question
  weeklyGoals: WeeklyGoals;
  visionBoard: VisionBoard;
  dashboardCardOrder?: DashboardCardOrder;
  parentPinHash?: string;
  parentPinSalt?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: string;
}

export type ArsenalCategory =
  | 'deyimler'
  | 'tdk'
  | 'ingilizce'
  | 'kavramlar'
  | 'mat-fen'
  | 'almanca';

export type ArsenalCardStatus =
  | 'Yeni'
  | 'Tekrar Gerekli'
  | 'Öğrenildi'
  | 'Pekiştirildi';

export interface ArsenalCard {
  id: string;
  category: ArsenalCategory;
  title: string;
  meaning: string; // Anlamı / Doğru-Yanlış Kıyaslaması / Temel Fark / Doğru Bilgi
  example: string; // Örnek Cümle / Diyalog / Örnek Soru Tuzağı
  tip?: string; // Kısa İpucu / Sık Karıştırılan Nokta
  synonyms?: string; // LGS İngilizce Eş Anlamlıları
  status: ArsenalCardStatus;
  firstStudiedAt?: string; // YYYY-MM-DD
  lastAuditedAt?: string; // YYYY-MM-DD
  correctAuditCount: number;
  isCustom?: boolean;
  updatedAt?: string;
}

export type WrongReviewStage = 1 | 2 | 'done';

export interface WrongReview {
  id: string;
  lesson: Subject;
  topic: string;
  rootCause: ErrorRootCause;
  note?: string;
  addedDate: string; // YYYY-MM-DD
  nextReviewDate: string; // YYYY-MM-DD
  stage: WrongReviewStage;
  updatedAt?: string;
}

export interface MotivationQuote {
  id: string;
  text: string;
  author: string;
}

export interface AppData {
  version: number;
  role: UserRole;
  settings: AppSettings;
  studyLogs: StudyLog[];
  readingLogs: ReadingLog[];
  plannerTasks: PlannerTask[];
  restDays: string[]; // YYYY-MM-DD dates marked as Rest / Recovery Day
  weeklyRestDayKeys: DayOfWeekKey[]; // Selected rest day(s) in current week planner
  writtenExams: WrittenExam[];
  mockExams: MockExam[];
  dailyCheckIns: Record<string, DailyCheckIn>;
  coachObservations: CoachObservation[];
  coachChatHistory: ChatMessage[];
  arsenalCards: ArsenalCard[];
  wrongReviews: WrongReview[];
  _rev?: number;
  _updatedAt?: string;
  _deletedIds?: string[];
  lastBackupAt?: string;
}

export interface ParsedQuickEntry {
  studyEntries: Array<{
    studyType: StudyType;
    subject: Subject;
    topic: string;
    durationMinutes: number;
    totalQuestions: number;
    correct: number;
    wrong: number;
    blank: number;
    errorCauses: ErrorRootCause[];
    lessonsLearned?: string[];
    lessonLearned?: string;
  }>;
  readingEntries: Array<{
    bookTitle: string;
    pages: number;
    durationMinutes: number;
    notes?: string;
  }>;
  summaryNote?: string;
}

export interface AiDraftWeeklyTask {
  day: DayOfWeekKey;
  subject: Subject;
  title: string;
  estimatedMinutes: number;
  targetQuestions?: number;
  isWrittenExamPrep?: boolean;
}

export interface AiDraftWeeklyPlan {
  rationale: string;
  restDayRecommendation?: DayOfWeekKey;
  tasks: AiDraftWeeklyTask[];
}

export interface AiExamPlanStep {
  date: string;
  title: string;
  focusType: 'Konu Tekrarı' | 'MEB Açık Uçlu' | 'Yanlış & Zor Soru' | 'Genel Prova';
  estimatedMinutes: number;
}

export interface AiExamPlanResponse {
  strategySummary: string;
  examPlans: Array<{
    examId: string;
    examLabel: string;
    steps: AiExamPlanStep[];
  }>;
}
