import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  AppData,
  BookMetaOverride,
  QuestionBankBook,
  QuestionBankLevel,
  QuestionBankTest,
  QuestionBankUnit,
  Subject,
} from '../types';
import { sanitizeForFirestore } from './storageService';

export const QB_CATALOG_CACHE_KEY = 'kocum_benim_qb_catalog_v1';
export const QB_CATALOG_META_CACHE_KEY = 'kocum_benim_qb_catalog_meta_v1';
export const QB_CATALOG_META_DOC_ID = '_catalogMeta';
export const QB_CATALOG_UPDATED_EVENT = 'kocum-qb-catalog-updated';
export const QB_FIRESTORE_COLLECTION = 'soruBankalari';
export const STATIC_CATALOG_URL = './data/questionBanks/catalog.json';
export const FIRESTORE_BATCH_CHUNK_SIZE = 400;

export type CatalogImportMode = 'merge' | 'replace';

export interface CatalogOperationProgress {
  phase: 'deleting' | 'writing';
  label: string;
  done: number;
  total: number;
}

export interface CatalogStats {
  bookCount: number;
  unitCount: number;
  testCount: number;
  totalQuestions: number;
}

export interface CatalogValidationResult {
  books: QuestionBankBook[];
  stats: CatalogStats;
  errors: string[];
  warnings: string[];
  detectedFormat: 'flat' | 'hierarchical' | 'unknown';
}

export interface CatalogImportPreviewBookItem {
  id: string;
  name: string;
  lesson: Subject;
  grade: 7 | 8;
  level: QuestionBankLevel;
  unitCount: number;
  testCount: number;
  questionCount: number;
  status: 'new' | 'update';
  matchedExistingTestCount: number;
}

export interface CatalogImportPreview {
  mode: CatalogImportMode;
  existingStats: CatalogStats;
  incomingStats: CatalogStats;
  books: CatalogImportPreviewBookItem[];
  newBookCount: number;
  updatedBookCount: number;
  matchingExistingTestCount: number;
  preservedProgressCount: number;
  existingProgressCount: number;
  brokenUncompletedTasksCount: number;
  brokenPlanTasksCount: number;
  brokenPoolTasksCount: number;
  totalUncompletedLinkedTasksCount: number;
  matchedUncompletedLinkedTasksCount: number;
}

export interface HybridCatalogLoadResult {
  books: QuestionBankBook[];
  staticCount: number;
  firestoreCount: number;
  fromCache: boolean;
  catalogManagedInFirestore: boolean;
  firestorePermissionDenied: boolean;
  firestoreError?: string;
}

interface CatalogMetaCache {
  catalogManagedInFirestore: boolean;
  customCatalogSyncedAt?: string;
}

const VALID_LEVELS: QuestionBankLevel[] = ['Temel', 'Orta', 'Yeni Nesil'];

export function computeCatalogStats(books: QuestionBankBook[]): CatalogStats {
  let unitCount = 0;
  let testCount = 0;
  let totalQuestions = 0;
  for (const book of books) {
    unitCount += book.units.length;
    for (const unit of book.units) {
      testCount += unit.tests.length;
      for (const test of unit.tests) {
        totalQuestions += test.questionCount;
      }
    }
  }
  return {
    bookCount: books.length,
    unitCount,
    testCount,
    totalQuestions,
  };
}

export function normalizeLessonToSubject(raw: unknown): Subject | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim();
  if (!cleaned) return null;
  const lower = cleaned.toLocaleLowerCase('tr-TR');

  if (lower === 'matematik' || lower === 'mat' || lower.startsWith('matematik')) {
    return 'Matematik';
  }
  if (
    lower === 'türkçe' ||
    lower === 'turkce' ||
    lower === 'tr' ||
    lower.startsWith('türkçe') ||
    lower.startsWith('turkce')
  ) {
    return 'Türkçe';
  }
  if (
    lower === 'fen' ||
    lower === 'fen bilimleri' ||
    lower === 'fen bilgisi' ||
    lower.includes('fen')
  ) {
    return 'Fen Bilimleri';
  }
  if (
    lower === 'sosyal' ||
    lower === 'sosyal bilgiler' ||
    lower === 'sosyal bilgiler / inkılap' ||
    lower === 'inkılap' ||
    lower === 'inkilap' ||
    lower.includes('sosyal') ||
    lower.includes('inkılap') ||
    lower.includes('inkilap')
  ) {
    return 'Sosyal Bilgiler / İnkılap';
  }
  if (
    lower === 'din' ||
    lower === 'din kültürü' ||
    lower === 'din kulturu' ||
    lower === 'dkab' ||
    lower.includes('din')
  ) {
    return 'Din Kültürü';
  }
  if (
    lower === 'ingilizce' ||
    lower === 'ing' ||
    lower === 'english' ||
    lower.includes('ingiliz')
  ) {
    return 'İngilizce';
  }
  if (
    lower === 'almanca' ||
    lower === 'alm' ||
    lower === 'deutsch' ||
    lower.includes('alman')
  ) {
    return 'Almanca';
  }
  if (
    lower === 'paragraf' ||
    lower === 'paragraf/mantık' ||
    lower === 'paragraf / mantık' ||
    lower.includes('paragraf') ||
    lower.includes('mantık') ||
    lower.includes('mantik')
  ) {
    return 'Paragraf/Mantık';
  }
  if (lower === 'diğer' || lower === 'diger') {
    return 'Diğer';
  }

  return null;
}

export function normalizeLevel(raw: unknown): {
  level: QuestionBankLevel;
  recognized: boolean;
} {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return { level: 'Orta', recognized: true };
  }
  const lower = String(raw).trim().toLocaleLowerCase('tr-TR');
  if (
    lower === 'temel' ||
    lower === 'kolay' ||
    lower === 'başlangıç' ||
    lower === 'baslangic'
  ) {
    return { level: 'Temel', recognized: true };
  }
  if (lower === 'orta' || lower === 'standart' || lower === 'normal') {
    return { level: 'Orta', recognized: true };
  }
  if (
    lower === 'yeni nesil' ||
    lower === 'yeninesil' ||
    lower === 'zor' ||
    lower === 'ileri' ||
    lower === 'lgs'
  ) {
    return { level: 'Yeni Nesil', recognized: true };
  }
  return { level: 'Orta', recognized: false };
}

export function normalizeGrade(raw: unknown): 7 | 8 | null {
  if (raw === 7 || raw === '7') return 7;
  if (raw === 8 || raw === '8') return 8;
  if (typeof raw === 'string') {
    const match = /\b(7|8)\b/.exec(raw.trim());
    if (match) {
      return match[1] === '7' ? 7 : 8;
    }
  }
  return null;
}

function slugifySafeId(text: string): string {
  const trMap: Record<string, string> = {
    ç: 'c',
    Ç: 'C',
    ğ: 'g',
    Ğ: 'G',
    ı: 'i',
    İ: 'I',
    ö: 'o',
    Ö: 'O',
    ş: 's',
    Ş: 'S',
    ü: 'u',
    Ü: 'U',
  };
  const replaced = text.replace(/[çÇğĞıİöÖşŞüÜ]/g, (ch) => trMap[ch] || ch);
  const cleaned = replaced
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned.slice(0, 64) || 'KITAP';
}

export function deriveBookId(
  rawBookId: string | undefined,
  firstTestId: string | undefined,
  bookName: string
): string {
  if (rawBookId && rawBookId.trim()) {
    return slugifySafeId(rawBookId.trim());
  }
  if (firstTestId && firstTestId.trim()) {
    const trimmed = firstTestId.trim();
    const uIndex = trimmed.search(/-U/i);
    if (uIndex > 0) {
      const prefix = trimmed.slice(0, uIndex);
      const safePrefix = slugifySafeId(prefix);
      if (safePrefix) return safePrefix;
    }
  }
  return slugifySafeId(bookName);
}

function pickField(obj: Record<string, unknown>, candidates: string[]): unknown {
  for (const key of candidates) {
    if (key in obj && obj[key] !== undefined && obj[key] !== null) {
      return obj[key];
    }
  }
  const lowerEntries = new Map<string, unknown>();
  for (const [k, v] of Object.entries(obj)) {
    lowerEntries.set(k.toLocaleLowerCase('tr-TR').trim(), v);
  }
  for (const key of candidates) {
    const found = lowerEntries.get(key.toLocaleLowerCase('tr-TR'));
    if (found !== undefined && found !== null) {
      return found;
    }
  }
  return undefined;
}

function hasStatusField(obj: Record<string, unknown>): boolean {
  for (const key of Object.keys(obj)) {
    const lower = key.toLocaleLowerCase('tr-TR').trim();
    if (lower === 'durum' || lower === 'status' || lower === 'cozuldu') {
      return true;
    }
  }
  return false;
}

function parsePositiveInt(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isInteger(raw) && raw > 0 ? raw : null;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const n = Number(trimmed);
    return Number.isInteger(n) && n > 0 ? n : null;
  }
  return null;
}

/**
 * Parses and validates catalog-only JSON in either:
 * 1) Flat Excel-JSON row array: [{ id, kitap, ders, sinif, unite, test, soruSayisi, seviye? }]
 * 2) Hierarchical catalog object: { version?, books: [...] }
 * Any `durum` / `status` column is intentionally ignored so all tests start clean.
 */
export function parseAndValidateCatalogJson(rawText: string): CatalogValidationResult {
  const emptyStats: CatalogStats = {
    bookCount: 0,
    unitCount: 0,
    testCount: 0,
    totalQuestions: 0,
  };

  if (!rawText || !rawText.trim()) {
    return {
      books: [],
      stats: emptyStats,
      errors: ['JSON içeriği boş. Lütfen bir dosya seçin veya JSON metnini yapıştırın.'],
      warnings: [],
      detectedFormat: 'unknown',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Sözdizimi hatası';
    return {
      books: [],
      stats: emptyStats,
      errors: [`Geçerli bir JSON formatı değil (${detail}).`],
      warnings: [],
      detectedFormat: 'unknown',
    };
  }

  const errors: string[] = [];
  const warnings: string[] = [];
  const seenTestIds = new Set<string>();
  const nowISO = new Date().toISOString();

  // Format 1: Flat Excel-JSON array
  if (Array.isArray(parsed)) {
    if (parsed.length === 0) {
      return {
        books: [],
        stats: emptyStats,
        errors: ['JSON dizisi boş. En az bir test satırı bulunmalıdır.'],
        warnings: [],
        detectedFormat: 'flat',
      };
    }

    let ignoredStatusWarningAdded = false;
    let unknownLevelWarningAdded = false;

    const bookMap = new Map<
      string,
      {
        book: QuestionBankBook;
        unitMap: Map<string, QuestionBankUnit>;
      }
    >();

    parsed.forEach((rawRow, idx) => {
      const rowNum = idx + 1;
      if (!rawRow || typeof rawRow !== 'object' || Array.isArray(rawRow)) {
        errors.push(`Satır ${rowNum}: Geçerli bir nesne (satır) değil.`);
        return;
      }

      const row = rawRow as Record<string, unknown>;
      if (!ignoredStatusWarningAdded && hasStatusField(row)) {
        ignoredStatusWarningAdded = true;
        warnings.push(
          'Dosyadaki "durum" alanı bilinçli olarak yoksayıldı; tüm testler temiz (Çözülmedi) olarak alınır.'
        );
      }

      const rawId = pickField(row, ['id', 'testId', 'test_id', 'kod']);
      const testId = typeof rawId === 'string' ? rawId.trim() : rawId !== undefined ? String(rawId).trim() : '';
      const rowLabel = testId ? `Satır ${rowNum} (${testId})` : `Satır ${rowNum}`;

      if (!testId) {
        errors.push(`${rowLabel}: "id" alanı zorunludur.`);
      } else if (seenTestIds.has(testId)) {
        errors.push(`${rowLabel}: Mükerrer test ID'si ("${testId}") tespit edildi.`);
      } else {
        seenTestIds.add(testId);
      }

      const rawBookName = pickField(row, ['kitap', 'book', 'kitapAdi', 'kitap_adi', 'name']);
      const bookName = typeof rawBookName === 'string' ? rawBookName.trim() : '';
      if (!bookName) {
        errors.push(`${rowLabel}: "kitap" (kitap adı) alanı zorunludur.`);
      }

      const rawLesson = pickField(row, ['ders', 'lesson', 'subject']);
      const lesson = normalizeLessonToSubject(rawLesson);
      if (!lesson) {
        errors.push(
          `${rowLabel}: Geçersiz veya eksik "ders" değeri (${String(rawLesson ?? 'boş')}).`
        );
      }

      const rawGrade = pickField(row, ['sinif', 'sınıf', 'grade']);
      const grade = normalizeGrade(rawGrade);
      if (!grade) {
        errors.push(
          `${rowLabel}: "sinif" alanı 7 veya 8 olmalıdır (girilen: ${String(rawGrade ?? 'boş')}).`
        );
      }

      const rawUnit = pickField(row, ['unite', 'ünite', 'unit', 'uniteAdi', 'üniteAdı']);
      const unitName = typeof rawUnit === 'string' ? rawUnit.trim() : '';
      if (!unitName) {
        errors.push(`${rowLabel}: "unite" (ünite adı) alanı zorunludur.`);
      }

      const rawTestName = pickField(row, ['test', 'testAdi', 'test_adi', 'testName']);
      const testName = typeof rawTestName === 'string' ? rawTestName.trim() : '';
      if (!testName) {
        errors.push(`${rowLabel}: "test" (test adı) alanı zorunludur.`);
      }

      const rawQCount = pickField(row, [
        'soruSayisi',
        'soru_sayisi',
        'soru',
        'questionCount',
        'soruAdedi',
      ]);
      const questionCount = parsePositiveInt(rawQCount);
      if (!questionCount) {
        errors.push(
          `${rowLabel}: "soruSayisi" 0'dan büyük bir tam sayı olmalıdır (girilen: ${String(
            rawQCount ?? 'boş'
          )}).`
        );
      }

      const rawLevel = pickField(row, ['seviye', 'level']);
      const { level, recognized } = normalizeLevel(rawLevel);
      if (!recognized && !unknownLevelWarningAdded) {
        unknownLevelWarningAdded = true;
        warnings.push(
          'Bazı satırlardaki "seviye" değeri Temel / Orta / Yeni Nesil dışında olduğu için varsayılan "Orta" olarak atandı.'
        );
      }

      if (!testId || !bookName || !lesson || !grade || !unitName || !testName || !questionCount) {
        return;
      }

      const rawBookId = pickField(row, ['kitapId', 'kitap_id', 'bookId', 'book_id']);
      const bookId = deriveBookId(
        typeof rawBookId === 'string' ? rawBookId : undefined,
        testId,
        bookName
      );

      let bookEntry = bookMap.get(bookId);
      if (!bookEntry) {
        bookEntry = {
          book: {
            id: bookId,
            name: bookName,
            lesson,
            grade,
            level,
            units: [],
            updatedAt: nowISO,
          },
          unitMap: new Map(),
        };
        bookMap.set(bookId, bookEntry);
      }

      let unitObj = bookEntry.unitMap.get(unitName);
      if (!unitObj) {
        unitObj = { name: unitName, tests: [] };
        bookEntry.unitMap.set(unitName, unitObj);
        bookEntry.book.units.push(unitObj);
      }

      unitObj.tests.push({
        id: testId,
        name: testName,
        questionCount,
      });
    });

    const books = Array.from(bookMap.values()).map((entry) => entry.book);
    return {
      books,
      stats: computeCatalogStats(books),
      errors,
      warnings,
      detectedFormat: 'flat',
    };
  }

  // Format 2: Hierarchical catalog object { version?, books: [...] }
  if (parsed && typeof parsed === 'object') {
    const root = parsed as Record<string, unknown>;
    const rawBooks = root.books;
    if (!Array.isArray(rawBooks)) {
      return {
        books: [],
        stats: emptyStats,
        errors: [
          'Tanınmayan JSON yapısı. Excel-JSON düz satır dizisi ([...]) veya { "books": [...] } biçiminde katalog bekleniyor.',
        ],
        warnings: [],
        detectedFormat: 'unknown',
      };
    }

    if (rawBooks.length === 0) {
      return {
        books: [],
        stats: emptyStats,
        errors: ['Katalogdaki "books" dizisi boş. En az bir kitap bulunmalıdır.'],
        warnings: [],
        detectedFormat: 'hierarchical',
      };
    }

    const books: QuestionBankBook[] = [];
    const seenBookIds = new Set<string>();
    let ignoredStatusWarningAdded = false;

    rawBooks.forEach((rawBook, bIdx) => {
      const bLabel = `Kitap #${bIdx + 1}`;
      if (!rawBook || typeof rawBook !== 'object' || Array.isArray(rawBook)) {
        errors.push(`${bLabel}: Geçerli bir kitap nesnesi değil.`);
        return;
      }

      const bObj = rawBook as Record<string, unknown>;
      const name = String(pickField(bObj, ['name', 'kitap', 'title']) ?? '').trim();
      const rawLesson = pickField(bObj, ['lesson', 'ders', 'subject']);
      const lesson = normalizeLessonToSubject(rawLesson);
      const rawGrade = pickField(bObj, ['grade', 'sinif', 'sınıf']);
      const grade = normalizeGrade(rawGrade);
      const rawLevel = pickField(bObj, ['level', 'seviye']);
      const { level } = normalizeLevel(rawLevel);
      const rawUnits = bObj.units;

      if (!name) {
        errors.push(`${bLabel}: Kitap "name" alanı zorunludur.`);
      }
      if (!lesson) {
        errors.push(
          `${bLabel} (${name || 'adsız'}): Geçersiz veya eksik "lesson" değeri (${String(
            rawLesson ?? 'boş'
          )}).`
        );
      }
      if (!grade) {
        errors.push(
          `${bLabel} (${name || 'adsız'}): "grade" alanı 7 veya 8 olmalıdır.`
        );
      }
      if (!Array.isArray(rawUnits) || rawUnits.length === 0) {
        errors.push(
          `${bLabel} (${name || 'adsız'}): En az bir ünite ("units") içermelidir.`
        );
        return;
      }

      let firstTestId: string | undefined;
      const units: QuestionBankUnit[] = [];

      rawUnits.forEach((rawUnit, uIdx) => {
        const uLabel = `${bLabel} / Ünite #${uIdx + 1}`;
        if (!rawUnit || typeof rawUnit !== 'object' || Array.isArray(rawUnit)) {
          errors.push(`${uLabel}: Geçerli bir ünite nesnesi değil.`);
          return;
        }
        const uObj = rawUnit as Record<string, unknown>;
        const uName = String(pickField(uObj, ['name', 'unite', 'ünite']) ?? '').trim();
        const rawTests = uObj.tests;

        if (!uName) {
          errors.push(`${uLabel}: Ünite "name" alanı zorunludur.`);
        }
        if (!Array.isArray(rawTests) || rawTests.length === 0) {
          errors.push(`${uLabel} (${uName || 'adsız'}): En az bir test içermelidir.`);
          return;
        }

        const tests: QuestionBankTest[] = [];
        rawTests.forEach((rawTest, tIdx) => {
          const tLabel = `${uLabel} / Test #${tIdx + 1}`;
          if (!rawTest || typeof rawTest !== 'object' || Array.isArray(rawTest)) {
            errors.push(`${tLabel}: Geçerli bir test nesnesi değil.`);
            return;
          }
          const tObj = rawTest as Record<string, unknown>;
          if (!ignoredStatusWarningAdded && hasStatusField(tObj)) {
            ignoredStatusWarningAdded = true;
            warnings.push(
              'Test nesnelerindeki "durum" alanı bilinçli olarak yoksayıldı; tüm testler temiz (Çözülmedi) olarak alınır.'
            );
          }

          const testId = String(pickField(tObj, ['id', 'testId']) ?? '').trim();
          const testName = String(pickField(tObj, ['name', 'test']) ?? '').trim();
          const rawQ = pickField(tObj, ['questionCount', 'soruSayisi', 'soru']);
          const questionCount = parsePositiveInt(rawQ);

          if (!testId) {
            errors.push(`${tLabel}: Test "id" alanı zorunludur.`);
          } else if (seenTestIds.has(testId)) {
            errors.push(`${tLabel} (${testId}): Mükerrer test ID'si tespit edildi.`);
          } else {
            seenTestIds.add(testId);
            if (!firstTestId) firstTestId = testId;
          }

          if (!testName) {
            errors.push(`${tLabel} (${testId || 'idsiz'}): Test "name" alanı zorunludur.`);
          }
          if (!questionCount) {
            errors.push(
              `${tLabel} (${testId || 'idsiz'}): "questionCount" 0'dan büyük tam sayı olmalıdır.`
            );
          }

          if (testId && testName && questionCount) {
            tests.push({ id: testId, name: testName, questionCount });
          }
        });

        if (uName && tests.length > 0) {
          units.push({ name: uName, tests });
        }
      });

      const rawId = typeof bObj.id === 'string' ? bObj.id : undefined;
      const bookId = deriveBookId(rawId, firstTestId, name || `kitap-${bIdx + 1}`);
      if (seenBookIds.has(bookId)) {
        errors.push(`${bLabel} (${bookId}): Aynı kitap ID'si katalogda birden fazla kez geçiyor.`);
      } else {
        seenBookIds.add(bookId);
      }

      if (name && lesson && grade && units.length > 0) {
        books.push({
          id: bookId,
          name,
          lesson,
          grade,
          level,
          units,
          updatedAt:
            typeof bObj.updatedAt === 'string' && bObj.updatedAt
              ? bObj.updatedAt
              : nowISO,
        });
      }
    });

    return {
      books,
      stats: computeCatalogStats(books),
      errors,
      warnings,
      detectedFormat: 'hierarchical',
    };
  }

  return {
    books: [],
    stats: emptyStats,
    errors: ['Geçersiz JSON kökü. Dizi veya nesne bekleniyor.'],
    warnings: [],
    detectedFormat: 'unknown',
  };
}

export function loadCachedCatalog(): QuestionBankBook[] {
  try {
    const raw = window.localStorage.getItem(QB_CATALOG_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (b): b is QuestionBankBook =>
        Boolean(b) &&
        typeof b === 'object' &&
        typeof b.id === 'string' &&
        b.id !== QB_CATALOG_META_DOC_ID &&
        typeof b.name === 'string' &&
        Array.isArray(b.units)
    );
  } catch {
    return [];
  }
}

export function saveCachedCatalog(books: QuestionBankBook[]): void {
  try {
    window.localStorage.setItem(QB_CATALOG_CACHE_KEY, JSON.stringify(books));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadCatalogMetaCache(): CatalogMetaCache {
  try {
    const raw = window.localStorage.getItem(QB_CATALOG_META_CACHE_KEY);
    if (!raw) return { catalogManagedInFirestore: false };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return { catalogManagedInFirestore: false };
    }
    return {
      catalogManagedInFirestore: Boolean(parsed.catalogManagedInFirestore),
      ...(typeof parsed.customCatalogSyncedAt === 'string'
        ? { customCatalogSyncedAt: parsed.customCatalogSyncedAt }
        : {}),
    };
  } catch {
    return { catalogManagedInFirestore: false };
  }
}

export function saveCatalogMetaCache(meta: CatalogMetaCache): void {
  try {
    window.localStorage.setItem(QB_CATALOG_META_CACHE_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

/**
 * Updates localStorage catalog cache and broadcasts a lightweight browser event
 * so all open views (Soru Bankaları, Haftalık Plan, Ana Panel, Dönem Özeti, YZ Koç)
 * reflect catalog additions/replacements instantaneously without a page reload.
 */
export function notifyCatalogUpdated(books: QuestionBankBook[]): void {
  saveCachedCatalog(books);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<{ books: QuestionBankBook[] }>(QB_CATALOG_UPDATED_EVENT, {
        detail: { books },
      })
    );
  }
}

function normalizeBookDoc(raw: unknown, docId: string): QuestionBankBook | null {
  if (!raw || typeof raw !== 'object') return null;
  if (docId === QB_CATALOG_META_DOC_ID) return null;
  const obj = raw as Record<string, unknown>;
  if (obj.isCatalogMeta === true) return null;

  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  const lesson = normalizeLessonToSubject(obj.lesson);
  const grade = normalizeGrade(obj.grade);
  const level = VALID_LEVELS.includes(obj.level as QuestionBankLevel)
    ? (obj.level as QuestionBankLevel)
    : 'Orta';
  if (!name || !lesson || !grade || !Array.isArray(obj.units)) return null;

  const units: QuestionBankUnit[] = [];
  for (const u of obj.units) {
    if (!u || typeof u !== 'object') continue;
    const uObj = u as Record<string, unknown>;
    const uName = typeof uObj.name === 'string' ? uObj.name.trim() : '';
    if (!uName || !Array.isArray(uObj.tests)) continue;
    const tests: QuestionBankTest[] = [];
    for (const t of uObj.tests) {
      if (!t || typeof t !== 'object') continue;
      const tObj = t as Record<string, unknown>;
      const tId = typeof tObj.id === 'string' ? tObj.id.trim() : '';
      const tName = typeof tObj.name === 'string' ? tObj.name.trim() : '';
      const qCount = parsePositiveInt(tObj.questionCount);
      if (tId && tName && qCount) {
        tests.push({ id: tId, name: tName, questionCount: qCount });
      }
    }
    if (tests.length > 0) {
      units.push({ name: uName, tests });
    }
  }

  if (units.length === 0) return null;

  return {
    id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : docId,
    name,
    lesson,
    grade,
    level,
    units,
    updatedAt:
      typeof obj.updatedAt === 'string' && obj.updatedAt
        ? obj.updatedAt
        : new Date().toISOString(),
    source: 'firestore',
  };
}

/**
 * Loads question bank books from two sources:
 * a) Static repo catalog: ./data/questionBanks/catalog.json (never fails if 404/empty)
 * b) Separate Firestore collection `soruBankalari` (overrides static records with same bookId)
 *
 * If `_catalogMeta.catalogManagedInFirestore === true` (set by Full Replace Mode 2),
 * static seed books from `./data/questionBanks/catalog.json` are NEVER merged back in,
 * preventing deleted default books from reappearing on page reload.
 */
export async function loadHybridCatalog(
  isCloudMode: boolean
): Promise<HybridCatalogLoadResult> {
  const localMeta = loadCatalogMetaCache();
  const cached = loadCachedCatalog();

  const firestoreBooks: QuestionBankBook[] = [];
  let firestorePermissionDenied = false;
  let firestoreError: string | undefined;
  let firestoreFailed = false;
  let firestoreCatalogManaged = false;
  let firestoreSyncedAt: string | undefined;

  if (isCloudMode) {
    try {
      const snap = await getDocs(collection(db, QB_FIRESTORE_COLLECTION));
      snap.forEach((docSnap) => {
        const rawData = docSnap.data();
        if (docSnap.id === QB_CATALOG_META_DOC_ID || rawData?.isCatalogMeta === true) {
          if (rawData?.catalogManagedInFirestore === true) {
            firestoreCatalogManaged = true;
            if (typeof rawData.customCatalogSyncedAt === 'string') {
              firestoreSyncedAt = rawData.customCatalogSyncedAt;
            }
          }
          return;
        }
        const normalized = normalizeBookDoc(rawData, docSnap.id);
        if (normalized) {
          firestoreBooks.push(normalized);
        }
      });
    } catch (err) {
      firestoreFailed = true;
      const code = (err as { code?: string })?.code || '';
      if (code === 'permission-denied') {
        firestorePermissionDenied = true;
      } else {
        firestoreError =
          err instanceof Error
            ? err.message
            : 'Bulut soru bankası kataloğu okunamadı.';
      }
    }
  }

  // Case A: Cloud mode & Firestore has explicitly taken full ownership of the catalog (Mode 2 Replace)
  if (isCloudMode && !firestoreFailed && firestoreCatalogManaged) {
    saveCatalogMetaCache({
      catalogManagedInFirestore: true,
      customCatalogSyncedAt: firestoreSyncedAt || new Date().toISOString(),
    });
    saveCachedCatalog(firestoreBooks);
    return {
      books: firestoreBooks,
      staticCount: 0,
      firestoreCount: firestoreBooks.length,
      fromCache: false,
      catalogManagedInFirestore: true,
      firestorePermissionDenied,
      firestoreError,
    };
  }

  // Case B: Cloud mode failed (offline/permission), but catalog was already managed cleanly -> use cache without resurrecting static seed
  if (isCloudMode && firestoreFailed && localMeta.catalogManagedInFirestore && cached.length > 0) {
    return {
      books: cached,
      staticCount: 0,
      firestoreCount: 0,
      fromCache: true,
      catalogManagedInFirestore: true,
      firestorePermissionDenied,
      firestoreError,
    };
  }

  // Case C: Local preview mode after Mode 2 Replace -> do NOT merge static seed books back in
  if (!isCloudMode && localMeta.catalogManagedInFirestore) {
    return {
      books: cached,
      staticCount: 0,
      firestoreCount: 0,
      fromCache: false,
      catalogManagedInFirestore: true,
      firestorePermissionDenied: false,
    };
  }

  // Default legacy/hybrid mode: fetch static seed catalog and overlay Firestore / local imports
  const staticBooks: QuestionBankBook[] = [];
  let staticFetchAttempted = false;

  try {
    staticFetchAttempted = true;
    const res = await fetch(STATIC_CATALOG_URL, { cache: 'no-cache' });
    if (res.ok) {
      const contentType = res.headers.get('content-type') || '';
      const text = await res.text();
      if (
        text.trim() &&
        !text.trim().startsWith('<') &&
        (contentType.includes('json') || text.trim().startsWith('{') || text.trim().startsWith('['))
      ) {
        const validated = parseAndValidateCatalogJson(text);
        if (validated.errors.length === 0 && validated.books.length > 0) {
          for (const b of validated.books) {
            staticBooks.push({ ...b, source: 'static' });
          }
        }
      }
    }
  } catch {
    // Missing or offline static catalog is completely valid — fall back gracefully
  }

  const mergedMap = new Map<string, QuestionBankBook>();
  for (const b of staticBooks) {
    mergedMap.set(b.id, b);
  }

  if (isCloudMode) {
    if (!firestoreFailed) {
      for (const b of firestoreBooks) {
        mergedMap.set(b.id, b);
      }
    } else if (cached.length > 0) {
      for (const b of cached) {
        if (!mergedMap.has(b.id) || b.source === 'firestore') {
          mergedMap.set(b.id, b);
        }
      }
      return {
        books: Array.from(mergedMap.values()),
        staticCount: staticBooks.length,
        firestoreCount: 0,
        fromCache: true,
        catalogManagedInFirestore: false,
        firestorePermissionDenied,
        firestoreError,
      };
    }
  } else {
    for (const b of cached) {
      if (b.source === 'firestore' || !mergedMap.has(b.id)) {
        mergedMap.set(b.id, b);
      }
    }
  }

  const merged = Array.from(mergedMap.values());
  if (merged.length > 0 || (staticFetchAttempted && !firestoreFailed)) {
    saveCachedCatalog(merged);
  }

  return {
    books: merged,
    staticCount: staticBooks.length,
    firestoreCount: firestoreBooks.length,
    fromCache: false,
    catalogManagedInFirestore: false,
    firestorePermissionDenied,
    firestoreError,
  };
}

function stripTransientBookFields(book: QuestionBankBook): Omit<QuestionBankBook, 'source'> {
  const { source: _ignored, ...rest } = book;
  return sanitizeForFirestore({
    ...rest,
    updatedAt: book.updatedAt || new Date().toISOString(),
  });
}

/**
 * Dry-run preview analysis for both Mode 1 (Safe Merge) and Mode 2 (Full Replace).
 * Never writes anything; strictly calculates impact counts on books, tests,
 * questionBankProgress, and linked uncompleted PlannerTasks.
 */
export function analyzeCatalogImportPreview(params: {
  mode: CatalogImportMode;
  incomingBooks: QuestionBankBook[];
  existingBooks: QuestionBankBook[];
  data: AppData;
}): CatalogImportPreview {
  const { mode, incomingBooks, existingBooks, data } = params;
  const existingStats = computeCatalogStats(existingBooks);
  const incomingStats = computeCatalogStats(incomingBooks);

  const existingBookMap = new Map<string, QuestionBankBook>();
  const existingTestIdSet = new Set<string>();
  for (const book of existingBooks) {
    existingBookMap.set(book.id, book);
    for (const unit of book.units) {
      for (const test of unit.tests) {
        existingTestIdSet.add(test.id);
      }
    }
  }

  const incomingTestIdSet = new Set<string>();
  let newBookCount = 0;
  let updatedBookCount = 0;
  let matchingExistingTestCount = 0;

  const books: CatalogImportPreviewBookItem[] = incomingBooks.map((book) => {
    const isUpdate = existingBookMap.has(book.id);
    if (isUpdate) updatedBookCount += 1;
    else newBookCount += 1;

    let testCount = 0;
    let questionCount = 0;
    let matchedInBook = 0;
    for (const unit of book.units) {
      for (const test of unit.tests) {
        testCount += 1;
        questionCount += test.questionCount;
        incomingTestIdSet.add(test.id);
        if (existingTestIdSet.has(test.id)) {
          matchedInBook += 1;
          matchingExistingTestCount += 1;
        }
      }
    }

    return {
      id: book.id,
      name: book.name,
      lesson: book.lesson,
      grade: book.grade,
      level: book.level,
      unitCount: book.units.length,
      testCount,
      questionCount,
      status: isUpdate ? 'update' : 'new',
      matchedExistingTestCount: matchedInBook,
    };
  });

  const progressEntries = Object.entries(data.questionBankProgress || {});
  const existingProgressCount = progressEntries.length;
  let preservedProgressCount = 0;
  for (const [testId] of progressEntries) {
    if (incomingTestIdSet.has(testId)) {
      preservedProgressCount += 1;
    }
  }

  let totalUncompletedLinkedTasksCount = 0;
  let brokenUncompletedTasksCount = 0;
  let brokenPlanTasksCount = 0;
  let brokenPoolTasksCount = 0;
  let matchedUncompletedLinkedTasksCount = 0;

  for (const task of data.plannerTasks || []) {
    if (!task.sourceTestId || task.completed) continue;
    totalUncompletedLinkedTasksCount += 1;
    if (incomingTestIdSet.has(task.sourceTestId)) {
      matchedUncompletedLinkedTasksCount += 1;
    } else {
      brokenUncompletedTasksCount += 1;
      if (task.day === 'pool') brokenPoolTasksCount += 1;
      else brokenPlanTasksCount += 1;
    }
  }

  return {
    mode,
    existingStats,
    incomingStats,
    books,
    newBookCount,
    updatedBookCount,
    matchingExistingTestCount,
    preservedProgressCount,
    existingProgressCount,
    brokenUncompletedTasksCount,
    brokenPlanTasksCount,
    brokenPoolTasksCount,
    totalUncompletedLinkedTasksCount,
    matchedUncompletedLinkedTasksCount,
  };
}

/**
 * Merges an incoming book definition onto an existing book WITHOUT ever deleting
 * existing tests in that book that are absent from the partial incoming JSON.
 * Matching test IDs update only their static catalog fields (name, questionCount, unit).
 */
function mergeSingleBookPreservingTests(
  existing: QuestionBankBook,
  incoming: QuestionBankBook,
  nowISO: string
): QuestionBankBook {
  const incomingTestIds = new Set<string>();
  const mergedUnits: QuestionBankUnit[] = incoming.units.map((u) => ({
    name: u.name,
    tests: u.tests.map((t) => {
      incomingTestIds.add(t.id);
      return { id: t.id, name: t.name, questionCount: t.questionCount };
    }),
  }));

  const unitByName = new Map<string, QuestionBankUnit>();
  for (const unit of mergedUnits) {
    unitByName.set(unit.name, unit);
  }

  // Keep any existing tests that were NOT in the incoming JSON so Mode 1 never deletes tests
  for (const existingUnit of existing.units) {
    const preservedTests = existingUnit.tests.filter((t) => !incomingTestIds.has(t.id));
    if (preservedTests.length === 0) continue;
    const targetUnit = unitByName.get(existingUnit.name);
    if (targetUnit) {
      targetUnit.tests.push(...preservedTests);
    } else {
      const clonedUnit: QuestionBankUnit = {
        name: existingUnit.name,
        tests: [...preservedTests],
      };
      mergedUnits.push(clonedUnit);
      unitByName.set(clonedUnit.name, clonedUnit);
    }
  }

  return {
    id: incoming.id,
    name: incoming.name,
    lesson: incoming.lesson,
    grade: incoming.grade,
    level: incoming.level,
    units: mergedUnits,
    updatedAt: nowISO,
    source: 'firestore',
  };
}

export function mergeBooksPreservingExisting(
  existingBooks: QuestionBankBook[],
  incomingBooks: QuestionBankBook[],
  nowISO = new Date().toISOString()
): { mergedAll: QuestionBankBook[]; booksToWrite: QuestionBankBook[] } {
  const mergedMap = new Map<string, QuestionBankBook>();
  for (const b of existingBooks) {
    mergedMap.set(b.id, b);
  }

  const booksToWrite: QuestionBankBook[] = [];
  for (const incoming of incomingBooks) {
    if (incoming.id === QB_CATALOG_META_DOC_ID) continue;
    const existing = mergedMap.get(incoming.id);
    const resolved: QuestionBankBook = existing
      ? mergeSingleBookPreservingTests(existing, incoming, nowISO)
      : {
          ...incoming,
          updatedAt: nowISO,
          source: 'firestore',
        };
    mergedMap.set(resolved.id, resolved);
    booksToWrite.push(resolved);
  }

  return {
    mergedAll: Array.from(mergedMap.values()),
    booksToWrite,
  };
}

function formatFirestoreWriteError(err: unknown, fallbackMessage: string): Error {
  const code = (err as { code?: string })?.code || '';
  if (code === 'permission-denied') {
    return new Error(
      'Firestore erişim izni yok (permission-denied): "soruBankalari" koleksiyonuna yazmak için Firebase Firestore kurallarınızda yetkili kullanıcılara izin vermeniz gerekir.'
    );
  }
  return new Error(
    err instanceof Error ? `${fallbackMessage}: ${err.message}` : fallbackMessage
  );
}

/**
 * MODE 1 (Kitap Ekle / Birleştir - Veri Korumalı):
 * Safely adds new books and updates static catalog fields of matching book/test IDs
 * without ever deleting existing books, tests, progress, or plan tasks.
 * Uses Firestore writeBatch in chunks of <= 400 with sanitizeForFirestore.
 */
export async function mergeBooksIntoCatalog(
  incomingBooks: QuestionBankBook[],
  existingBooks: QuestionBankBook[],
  isCloudMode: boolean,
  onProgress?: (progress: CatalogOperationProgress) => void
): Promise<QuestionBankBook[]> {
  if (incomingBooks.length === 0) {
    throw new Error('İçe aktarılacak geçerli kitap bulunamadı.');
  }

  const nowISO = new Date().toISOString();
  const { mergedAll, booksToWrite } = mergeBooksPreservingExisting(
    existingBooks,
    incomingBooks,
    nowISO
  );

  if (isCloudMode) {
    try {
      const total = booksToWrite.length;
      let done = 0;
      onProgress?.({
        phase: 'writing',
        label: 'Kitaplar bulut kataloğuna kaydediliyor...',
        done: 0,
        total,
      });

      for (let i = 0; i < booksToWrite.length; i += FIRESTORE_BATCH_CHUNK_SIZE) {
        const chunk = booksToWrite.slice(i, i + FIRESTORE_BATCH_CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const book of chunk) {
          const ref = doc(db, QB_FIRESTORE_COLLECTION, book.id);
          batch.set(ref, stripTransientBookFields(book));
        }
        await batch.commit();
        done += chunk.length;
        onProgress?.({
          phase: 'writing',
          label: 'Kitaplar bulut kataloğuna kaydediliyor...',
          done,
          total,
        });
      }
    } catch (err) {
      throw formatFirestoreWriteError(err, 'Bulut kataloğuna kaydedilemedi');
    }
  } else {
    onProgress?.({
      phase: 'writing',
      label: 'Kitaplar yerel kataloğa kaydediliyor...',
      done: booksToWrite.length,
      total: booksToWrite.length,
    });
  }

  notifyCatalogUpdated(mergedAll);
  return mergedAll;
}

/**
 * MODE 2 (Kataloğu Sıfırla ve Yeni Setle Değiştir - Tam Değişim):
 * 1) Validates non-empty incoming books BEFORE deleting anything.
 * 2) Deletes all existing book documents in `soruBankalari` using Firestore writeBatch (<=400/batch).
 * 3) Writes all new book documents + `_catalogMeta` sentinel (`catalogManagedInFirestore: true`)
 *    in chunks of <=400 with sanitizeForFirestore so static catalog.json seed never resurrects old books.
 */
export async function replaceCatalogBooks(
  incomingBooks: QuestionBankBook[],
  isCloudMode: boolean,
  onProgress?: (progress: CatalogOperationProgress) => void
): Promise<QuestionBankBook[]> {
  if (incomingBooks.length === 0) {
    throw new Error('Yeni katalog boş olamaz. Değişim işlemi iptal edildi.');
  }

  const nowISO = new Date().toISOString();
  const stampedIncoming: QuestionBankBook[] = incomingBooks
    .filter((b) => b.id !== QB_CATALOG_META_DOC_ID)
    .map((b) => ({
      ...b,
      updatedAt: nowISO,
      source: 'firestore',
    }));

  if (stampedIncoming.length === 0) {
    throw new Error('Geçerli kitap kaydı bulunamadığı için değişim işlemi iptal edildi.');
  }

  if (isCloudMode) {
    try {
      // Step 1: List all current documents in soruBankalari so even orphan docs are cleanly removed
      const existingSnap = await getDocs(collection(db, QB_FIRESTORE_COLLECTION));
      const docIdsToDelete: string[] = [];
      existingSnap.forEach((docSnap) => {
        if (docSnap.id !== QB_CATALOG_META_DOC_ID) {
          docIdsToDelete.push(docSnap.id);
        }
      });

      const deleteTotal = docIdsToDelete.length;
      if (deleteTotal > 0) {
        let deletedDone = 0;
        onProgress?.({
          phase: 'deleting',
          label: 'Eski katalog temizleniyor...',
          done: 0,
          total: deleteTotal,
        });

        for (let i = 0; i < docIdsToDelete.length; i += FIRESTORE_BATCH_CHUNK_SIZE) {
          const chunk = docIdsToDelete.slice(i, i + FIRESTORE_BATCH_CHUNK_SIZE);
          const batch = writeBatch(db);
          for (const id of chunk) {
            batch.delete(doc(db, QB_FIRESTORE_COLLECTION, id));
          }
          await batch.commit();
          deletedDone += chunk.length;
          onProgress?.({
            phase: 'deleting',
            label: 'Eski katalog temizleniyor...',
            done: deletedDone,
            total: deleteTotal,
          });
        }
      }

      // Step 2: Write all new books + `_catalogMeta` sentinel in chunks <= 400
      const writeTotal = stampedIncoming.length;
      let writeDone = 0;
      onProgress?.({
        phase: 'writing',
        label: 'Yeni kitaplar yükleniyor...',
        done: 0,
        total: writeTotal,
      });

      // Reserve 1 slot in the last batch (or dedicated slot) for `_catalogMeta`
      const maxBooksPerChunk = FIRESTORE_BATCH_CHUNK_SIZE - 1;
      for (let i = 0; i < stampedIncoming.length; i += maxBooksPerChunk) {
        const chunk = stampedIncoming.slice(i, i + maxBooksPerChunk);
        const isLastChunk = i + maxBooksPerChunk >= stampedIncoming.length;
        const batch = writeBatch(db);

        for (const book of chunk) {
          batch.set(doc(db, QB_FIRESTORE_COLLECTION, book.id), stripTransientBookFields(book));
        }

        if (isLastChunk) {
          batch.set(
            doc(db, QB_FIRESTORE_COLLECTION, QB_CATALOG_META_DOC_ID),
            sanitizeForFirestore({
              isCatalogMeta: true,
              catalogManagedInFirestore: true,
              customCatalogSyncedAt: nowISO,
              bookCount: stampedIncoming.length,
              updatedAt: nowISO,
            })
          );
        }

        await batch.commit();
        writeDone += chunk.length;
        onProgress?.({
          phase: 'writing',
          label: 'Yeni kitaplar yükleniyor...',
          done: writeDone,
          total: writeTotal,
        });
      }
    } catch (err) {
      throw formatFirestoreWriteError(err, 'Katalog tam değişimi sırasında hata oluştu');
    }
  } else {
    onProgress?.({
      phase: 'deleting',
      label: 'Eski yerel katalog temizleniyor...',
      done: 1,
      total: 1,
    });
    onProgress?.({
      phase: 'writing',
      label: 'Yeni kitaplar yerel kataloğa yükleniyor...',
      done: stampedIncoming.length,
      total: stampedIncoming.length,
    });
  }

  saveCatalogMetaCache({
    catalogManagedInFirestore: true,
    customCatalogSyncedAt: nowISO,
  });
  notifyCatalogUpdated(stampedIncoming);
  return stampedIncoming;
}

/**
 * Backward-compatible alias for Mode 1 (Safe Merge).
 */
export async function saveBooksToCatalog(
  incomingBooks: QuestionBankBook[],
  existingBooks: QuestionBankBook[],
  isCloudMode: boolean
): Promise<QuestionBankBook[]> {
  return mergeBooksIntoCatalog(incomingBooks, existingBooks, isCloudMode);
}

export async function deleteBookFromCatalog(
  bookId: string,
  existingBooks: QuestionBankBook[],
  isCloudMode: boolean
): Promise<QuestionBankBook[]> {
  if (isCloudMode) {
    try {
      await deleteDoc(doc(db, QB_FIRESTORE_COLLECTION, bookId));
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'permission-denied') {
        throw new Error(
          'Firestore erişim izni yok (permission-denied): "soruBankalari" koleksiyonundan silme yetkisi bulunmuyor.'
        );
      }
      throw new Error(
        err instanceof Error ? `Kitap buluttan silinemedi: ${err.message}` : 'Kitap silinemedi.'
      );
    }
  }

  const remaining = existingBooks.filter((b) => b.id !== bookId);
  notifyCatalogUpdated(remaining);
  return remaining;
}

export function applyBookMetaOverrides(
  book: QuestionBankBook,
  overrides?: Record<string, BookMetaOverride>
): QuestionBankBook {
  const ov = overrides?.[book.id];
  if (!ov) return book;
  return {
    ...book,
    grade: ov.grade === 7 || ov.grade === 8 ? ov.grade : book.grade,
    level:
      ov.level && VALID_LEVELS.includes(ov.level) ? ov.level : book.level,
  };
}

export function buildMergedCatalogJson(
  existingBooks: QuestionBankBook[],
  incomingBooks: QuestionBankBook[] = []
): string {
  const mergedMap = new Map<string, Omit<QuestionBankBook, 'source'>>();
  for (const b of existingBooks) {
    mergedMap.set(b.id, stripTransientBookFields(b));
  }
  for (const b of incomingBooks) {
    mergedMap.set(b.id, stripTransientBookFields(b));
  }

  const payload = {
    version: 1,
    updatedAt: new Date().toISOString(),
    books: Array.from(mergedMap.values()),
  };
  return JSON.stringify(payload, null, 2);
}

export function triggerJsonDownload(filename: string, jsonContent: string): void {
  const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function getSampleCatalogTemplateJson(): string {
  const sample = {
    version: 1,
    updatedAt: new Date().toISOString(),
    books: [
      {
        id: 'FEN7-ORNEK',
        name: '7. Sınıf Fen Bilimleri Örnek Soru Bankası',
        lesson: 'Fen Bilimleri',
        grade: 7,
        level: 'Orta',
        updatedAt: new Date().toISOString(),
        units: [
          {
            name: '1. Ünite: Güneş Sistemi ve Ötesi',
            tests: [
              { id: 'FEN7-ORNEK-U01-T01', name: 'Test 1 - Uzay Araştırmaları', questionCount: 16 },
              { id: 'FEN7-ORNEK-U01-T02', name: 'Test 2 - Gök Cisimleri', questionCount: 18 },
              { id: 'FEN7-ORNEK-U01-T03', name: 'Test 3 - Ünite Tarama (Yeni Nesil)', questionCount: 14 },
            ],
          },
          {
            name: '2. Ünite: Hücre ve Bölünmeler',
            tests: [
              { id: 'FEN7-ORNEK-U02-T01', name: 'Test 4 - Hücrenin Yapısı', questionCount: 16 },
              { id: 'FEN7-ORNEK-U02-T02', name: 'Test 5 - Mitoz Bölünme', questionCount: 15 },
              { id: 'FEN7-ORNEK-U02-T03', name: 'Test 6 - Mayoz Bölünme', questionCount: 16 },
            ],
          },
        ],
      },
    ],
  };
  return JSON.stringify(sample, null, 2);
}
