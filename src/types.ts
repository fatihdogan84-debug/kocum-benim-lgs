export type UserRole = 'student' | 'coach';

export type ThemeId =
  | 'minimal-light'
  | 'deep-space'
  | 'forest-focus'
  | 'dynamic-academy'
  | 'sunset-warm'
  | 'lavender-pastel'
  | 'ocean-mint'
  | 'cyber-night'
  | 'custom';

export type NavTab =
  | 'dashboard'
  | 'study-log'
  | 'planner'
  | 'question-banks'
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
export type TieredExamPriority = 'Kritik' | 'Yüksek' | 'Orta' | 'Normal';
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
  sourceTestId?: string;
  sourceTaskId?: string;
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

export interface CompletedBook {
  id: string;
  title: string;
  author?: string;
  totalPages?: number;
  totalMinutes?: number;
  sessionCount?: number;
  startedAt?: string; // YYYY-MM-DD
  completedAt: string; // YYYY-MM-DD
  seasonId?: string;
  seasonName?: string;
  rating?: number; // 1-5
  note?: string;
  updatedAt?: string;
}

export type PlannerTaskKind = 'standard' | 'question_bank' | 'mock_exam';

export interface MockExamTaskPrefill {
  nonce: number;
  taskId?: string;
  name: string;
  date: string; // YYYY-MM-DD
  examType: MockExamType;
  plannedQuestions?: number;
  durationMinutes?: number;
  note?: string;
}

export interface PlannerTask {
  id: string;
  title: string;
  subject: Subject;
  day: DayOfWeekKey | 'pool';
  taskKind?: PlannerTaskKind; // Optional kind: 'standard' | 'question_bank' | 'mock_exam' (legacy fallback: sourceTestId ? 'question_bank' : 'standard')
  examType?: MockExamType; // Optional mock exam type when taskKind === 'mock_exam' ('standard_lgs' | 'branch_custom')
  estimatedMinutes?: number;
  targetQuestions?: number;
  completed: boolean;
  isWrittenExamPrep?: boolean;
  linkedExamId?: string;
  linkedStepId?: string;
  sourceTestId?: string;
  scheduledDate?: string; // Optional exact YYYY-MM-DD (Europe/Istanbul)
  assignedDate?: string; // Optional explicit YYYY-MM-DD assignment date (synced with scheduledDate)
  weekStart?: string; // Optional Monday YYYY-MM-DD of the assigned week
  note?: string;
  completedDurationMinutes?: number;
  completedCorrect?: number;
  completedWrong?: number;
  completedBlank?: number;
  completedAt?: string; // YYYY-MM-DD
  createdAt?: string; // Optional ISO date/timestamp for legacy week fallback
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
  strategyNote?: string;
  updatedAt?: string;
}

export interface MockBranchResult {
  branch: MockBranch;
  questionCount?: number; // Optional per-branch question count (legacy fallback: standard LGS count)
  correct: number;
  wrong: number;
  blank: number;
  durationMinutes?: number; // Optional per-branch duration (undefined if unknown)
}

export type MockExamType = 'standard_lgs' | 'branch_custom';

export interface MockQuickErrorTag {
  cause: ErrorRootCause;
  branch?: MockBranch;
}

export interface MockExam {
  id: string;
  name: string;
  date: string; // YYYY-MM-DD
  examType?: MockExamType; // Optional classification: standard 90-q LGS vs branch/custom
  totalQuestions?: number; // Optional total questions (auto-synced with branch counts)
  durationMinutes?: number; // Optional total duration in minutes (undefined if not entered)
  totalDurationMinutes?: number; // Legacy total duration field (backward-compatible)
  verbalDurationMinutes?: number; // Optional Sözel session duration (e.g. 75 dk)
  numericalDurationMinutes?: number; // Optional Sayısal session duration (e.g. 80 dk)
  branches: MockBranchResult[];
  errorCauseCounts: Partial<Record<ErrorRootCause, number>>;
  quickErrorTags?: MockQuickErrorTag[]; // Optional 1-tap root cause (+ optional branch) chips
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

export interface CapacityThresholds {
  rahatMaxMin: number;
  dengeliMaxMin: number;
}

export type DailyFreeTimeTag =
  | 'okul_gunu'
  | 'okul_yok'
  | 'sinav_haftasi'
  | 'etkinlik'
  | 'mola'
  | 'ozel';

export interface DailyFreeTimeOverride {
  minutes: number;
  tag?: DailyFreeTimeTag;
  note?: string; // max 100 chars
  updatedAt?: string;
}

export type WeeklyFreeTimeTemplate = Record<DayOfWeekKey, number>;

export interface DensityPercentThresholds {
  relaxedMaxPct: number;
  balancedMaxPct: number;
  busyMaxPct: number;
}

export interface AppSettings {
  theme: ThemeId;
  lgsDate: string; // 2028-06-11
  seasons: Season[];
  paceTargets: Record<Subject, number>; // target minutes per question
  weeklyGoals: WeeklyGoals;
  capacityThresholds?: CapacityThresholds;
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
  sourceTestId?: string;
  updatedAt?: string;
}

export interface MotivationQuote {
  id: string;
  text: string;
  author: string;
}

export type QuestionBankLevel = 'Temel' | 'Orta' | 'Yeni Nesil';

export type QuestionBankTestStatus =
  | 'unsolved'
  | 'assigned'
  | 'in_progress'
  | 'solved_legacy'
  | 'solved'
  | 'review_needed';

export interface QuestionBankTest {
  id: string;
  name: string;
  questionCount: number;
}

export interface QuestionBankUnit {
  name: string;
  tests: QuestionBankTest[];
}

export interface QuestionBankBook {
  id: string;
  name: string;
  lesson: Subject;
  grade: 7 | 8;
  level: QuestionBankLevel;
  units: QuestionBankUnit[];
  updatedAt: string;
  source?: 'static' | 'firestore';
}

export interface QuestionBankProgressEntry {
  s: QuestionBankTestStatus;
  at?: string; // Assigned target date YYYY-MM-DD
  cd?: string; // Completed date YYYY-MM-DD
  dur?: number; // Duration in minutes
  c?: number; // Correct
  w?: number; // Wrong
  b?: number; // Blank
  m?: string; // Error root cause
  note?: string;
  rc?: number; // Review count
  src?: string;
  u: number; // Updated timestamp (ms)
}

export interface BookMetaOverride {
  grade?: 7 | 8;
  level?: QuestionBankLevel;
  updatedAt: number;
}

export type NtfyEventKey =
  | 'plannedTaskCompleted'
  | 'allDailyTasksCompleted'
  | 'mockExamSaved'
  | 'bookCompleted'
  | 'freeStudySaved'
  | 'readingSessionSaved'
  | 'miniQuizCompleted'
  | 'taskStarted';

export interface NotificationEventSettings {
  plannedTaskCompleted: boolean;
  allDailyTasksCompleted: boolean;
  mockExamSaved: boolean;
  bookCompleted: boolean;
  freeStudySaved: boolean;
  readingSessionSaved: boolean;
  miniQuizCompleted: boolean;
  taskStarted: boolean;
}

export interface NotificationSettings {
  enabled: boolean;
  ntfyTopic: string;
  relayUrl?: string;
  onlyInStudentMode: boolean;
  events: NotificationEventSettings;
  updatedAt?: string;
}

export interface AppData {
  version: number;
  role: UserRole;
  settings: AppSettings;
  studyLogs: StudyLog[];
  readingLogs: ReadingLog[];
  completedBooks?: CompletedBook[];
  plannerTasks: PlannerTask[];
  restDays: string[]; // YYYY-MM-DD dates marked as Rest / Recovery Day
  weeklyRestDayKeys: DayOfWeekKey[]; // Selected rest day(s) weekly template
  restDayExclusions?: string[]; // Optional YYYY-MM-DD explicit overrides turning off weekly template on specific dates
  weeklyFreeTimeTemplate?: Partial<Record<DayOfWeekKey, number>>; // Optional default daily free time in minutes (Pazartesi–Pazar)
  dailyFreeTimeOverrides?: Record<string, DailyFreeTimeOverride>; // Optional YYYY-MM-DD date-specific free time overrides (only diffs from template)
  densityPercentThresholds?: DensityPercentThresholds; // Optional percentage thresholds (defaults 30 / 55 / 75)
  notificationSettings?: NotificationSettings; // Optional ntfy.sh parent push notification settings
  writtenExams: WrittenExam[];
  mockExams: MockExam[];
  dailyCheckIns: Record<string, DailyCheckIn>;
  coachObservations: CoachObservation[];
  coachChatHistory: ChatMessage[];
  arsenalCards: ArsenalCard[];
  wrongReviews: WrongReview[];
  questionBankProgress?: Record<string, QuestionBankProgressEntry>;
  archivedBookIds?: string[];
  bookMetaOverrides?: Record<string, BookMetaOverride>;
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
