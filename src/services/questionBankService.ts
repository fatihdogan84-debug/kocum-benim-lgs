import { collection, deleteDoc, doc, getDocs, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import {
  BookMetaOverride,
  QuestionBankBook,
  QuestionBankLevel,
  QuestionBankTest,
  QuestionBankUnit,
  Subject,
} from '../types';
import { sanitizeForFirestore } from './storageService';

export const QB_CATALOG_CACHE_KEY = 'kocum_benim_qb_catalog_v1';
export const QB_FIRESTORE_COLLECTION = 'soruBankalari';
export const STATIC_CATALOG_URL = './data/questionBanks/catalog.json';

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

export interface HybridCatalogLoadResult {
  books: QuestionBankBook[];
  staticCount: number;
  firestoreCount: number;
  fromCache: boolean;
  firestorePermissionDenied: boolean;
  firestoreError?: string;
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

function normalizeBookDoc(raw: unknown, docId: string): QuestionBankBook | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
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
 * Caches merged catalog in localStorage for fast reloads and offline fallback.
 */
export async function loadHybridCatalog(
  isCloudMode: boolean
): Promise<HybridCatalogLoadResult> {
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

  const firestoreBooks: QuestionBankBook[] = [];
  let firestorePermissionDenied = false;
  let firestoreError: string | undefined;
  let firestoreFailed = false;

  if (isCloudMode) {
    try {
      const snap = await getDocs(collection(db, QB_FIRESTORE_COLLECTION));
      snap.forEach((docSnap) => {
        const normalized = normalizeBookDoc(docSnap.data(), docSnap.id);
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

  const cached = loadCachedCatalog();

  // Merge: static first, then dynamic (Firestore in cloud mode, or local cached imports in local mode)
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
      // Offline/permission fallback: merge cached dynamic books on top of static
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
        firestorePermissionDenied,
        firestoreError,
      };
    }
  } else {
    // Local preview mode: keep any locally imported books stored in cache overriding static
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
    firestorePermissionDenied,
    firestoreError,
  };
}

function stripTransientBookFields(book: QuestionBankBook): Omit<QuestionBankBook, 'source'> {
  const { source: _ignored, ...rest } = book;
  return sanitizeForFirestore({
    ...rest,
    updatedAt: new Date().toISOString(),
  });
}

/**
 * Writes each imported book into its own document in `soruBankalari/{bookId}` (never into kocumBenim/ortakAlan).
 * In local preview mode, persists cleanly into the local catalog cache.
 */
export async function saveBooksToCatalog(
  incomingBooks: QuestionBankBook[],
  existingBooks: QuestionBankBook[],
  isCloudMode: boolean
): Promise<QuestionBankBook[]> {
  const nowISO = new Date().toISOString();
  const stampedIncoming: QuestionBankBook[] = incomingBooks.map((b) => ({
    ...b,
    updatedAt: nowISO,
    source: 'firestore',
  }));

  if (isCloudMode) {
    try {
      for (const book of stampedIncoming) {
        const ref = doc(db, QB_FIRESTORE_COLLECTION, book.id);
        await setDoc(ref, stripTransientBookFields(book));
      }
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'permission-denied') {
        throw new Error(
          'Firestore erişim izni yok (permission-denied): "soruBankalari" koleksiyonuna yazmak için Firebase Firestore kurallarınızda yetkili kullanıcılara izin vermeniz gerekir. Alternatif olarak "Birleşik catalog.json İndir" ile statik kataloğa ekleyebilirsiniz.'
        );
      }
      throw new Error(
        err instanceof Error
          ? `Bulut kataloğuna kaydedilemedi: ${err.message}`
          : 'Bulut kataloğuna kaydedilirken beklenmeyen bir hata oluştu.'
      );
    }
  }

  const mergedMap = new Map<string, QuestionBankBook>();
  for (const b of existingBooks) mergedMap.set(b.id, b);
  for (const b of stampedIncoming) mergedMap.set(b.id, b);

  const merged = Array.from(mergedMap.values());
  saveCachedCatalog(merged);
  return merged;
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
  saveCachedCatalog(remaining);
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
