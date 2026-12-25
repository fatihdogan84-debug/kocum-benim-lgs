import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Download,
  FileJson,
  Layers,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AppData, QuestionBankBook } from '../types';
import {
  analyzeCatalogImportPreview,
  buildMergedCatalogJson,
  CatalogImportMode,
  CatalogOperationProgress,
  getSampleCatalogTemplateJson,
  mergeBooksIntoCatalog,
  parseAndValidateCatalogJson,
  replaceCatalogBooks,
  triggerJsonDownload,
} from '../services/questionBankService';
import { CatalogReplaceCleanupOptions } from '../services/questionBankSync';
import { formatTRNumber, isDarkThemeId } from '../utils/calculations';

export interface QuestionBankImportResult {
  mode: CatalogImportMode;
  nextBooks: QuestionBankBook[];
  importedBookCount: number;
  importedTestCount: number;
  importedQuestionCount: number;
  cleanupOptions?: CatalogReplaceCleanupOptions;
}

interface QuestionBankImportModalProps {
  isOpen: boolean;
  existingBooks: QuestionBankBook[];
  data: AppData;
  isCloudMode: boolean;
  onClose: () => void;
  onExportFullBackup: () => void;
  onCatalogImported: (result: QuestionBankImportResult) => void;
}

export const QuestionBankImportModal: React.FC<QuestionBankImportModalProps> = ({
  isOpen,
  existingBooks,
  data,
  isCloudMode,
  onClose,
  onExportFullBackup,
  onCatalogImported,
}) => {
  const isDark = isDarkThemeId(data.settings.theme);

  const [mode, setMode] = useState<CatalogImportMode>('merge');
  const [rawText, setRawText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Mode 2 safeguards (both checked by default per spec)
  const [resetProgress, setResetProgress] = useState(true);
  const [removeBrokenTasks, setRemoveBrokenTasks] = useState(true);
  const [confirmKeyword, setConfirmKeyword] = useState('');
  const [backupDownloaded, setBackupDownloaded] = useState(false);
  const [showReplaceBookList, setShowReplaceBookList] = useState(false);

  // Execution state
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState<CatalogOperationProgress | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Reset transient confirmation/progress state whenever modal opens
  useEffect(() => {
    if (isOpen) {
      setConfirmKeyword('');
      setSaveError(null);
      setProgress(null);
      setBackupDownloaded(false);
    }
  }, [isOpen]);

  const handleModeSwitch = (nextMode: CatalogImportMode) => {
    if (saving || nextMode === mode) return;
    setMode(nextMode);
    setConfirmKeyword('');
    setSaveError(null);
  };

  const validation = useMemo(() => {
    if (!rawText.trim()) return null;
    return parseAndValidateCatalogJson(rawText);
  }, [rawText]);

  const isValidJson =
    Boolean(validation) &&
    validation!.errors.length === 0 &&
    validation!.books.length > 0;

  const preview = useMemo(() => {
    if (!isValidJson || !validation) return null;
    return analyzeCatalogImportPreview({
      mode,
      incomingBooks: validation.books,
      existingBooks,
      data,
    });
  }, [isValidJson, validation, mode, existingBooks, data]);

  const normalizedKeyword = confirmKeyword.trim().toUpperCase();
  const isReplaceConfirmed =
    normalizedKeyword === 'SIFIRLA' ||
    confirmKeyword.trim().toLocaleUpperCase('tr-TR') === 'SIFIRLA';

  const canSubmit =
    isValidJson &&
    !saving &&
    (mode === 'merge' || isReplaceConfirmed);

  if (!isOpen) return null;

  const loadFile = (file: File) => {
    setSaveError(null);
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setRawText(content);
    };
    reader.onerror = () => {
      setSaveError('Dosya okunamadı. Lütfen geçerli bir UTF-8 .json dosyası seçin.');
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) loadFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (saving) return;
    const file = e.dataTransfer.files?.[0];
    if (file) loadFile(file);
  };

  const handleDownloadBackup = () => {
    onExportFullBackup();
    setBackupDownloaded(true);
  };

  const handleExecuteImport = async () => {
    if (!validation || !isValidJson) return;
    if (mode === 'replace' && !isReplaceConfirmed) return;

    setSaving(true);
    setSaveError(null);
    setProgress(null);

    try {
      let nextBooks: QuestionBankBook[];
      if (mode === 'merge') {
        nextBooks = await mergeBooksIntoCatalog(
          validation.books,
          existingBooks,
          isCloudMode,
          (p) => setProgress(p)
        );
      } else {
        nextBooks = await replaceCatalogBooks(
          validation.books,
          isCloudMode,
          (p) => setProgress(p)
        );
      }

      onCatalogImported({
        mode,
        nextBooks,
        importedBookCount: validation.stats.bookCount,
        importedTestCount: validation.stats.testCount,
        importedQuestionCount: validation.stats.totalQuestions,
        ...(mode === 'replace'
          ? {
              cleanupOptions: {
                resetProgress,
                removeBrokenTasks,
              },
            }
          : {}),
      });

      setRawText('');
      setFileName(null);
      setConfirmKeyword('');
      setProgress(null);
      onClose();
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : 'Katalog işlemi sırasında beklenmeyen bir hata oluştu.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadMergedJson = () => {
    if (!validation || !isValidJson) return;
    const mergedText =
      mode === 'replace'
        ? buildMergedCatalogJson([], validation.books)
        : buildMergedCatalogJson(existingBooks, validation.books);
    triggerJsonDownload('catalog.json', mergedText);
  };

  // Theme-safe high-contrast danger / warning / success classes for all 8 themes
  const dangerPanelCls = isDark
    ? 'bg-rose-500/14 border-rose-400/45 text-rose-100'
    : 'bg-rose-50 border-rose-300 text-rose-950';
  const dangerTextStrongCls = isDark ? 'text-rose-200' : 'text-rose-800';
  const dangerSubTextCls = isDark ? 'text-rose-200/90' : 'text-rose-700';
  const dangerBadgeCls = isDark
    ? 'bg-rose-500/25 text-rose-100 border border-rose-400/40'
    : 'bg-rose-100 text-rose-800 border border-rose-200';
  const dangerBtnCls = isDark
    ? 'bg-rose-600 hover:bg-rose-500 text-white'
    : 'bg-rose-600 hover:bg-rose-700 text-white';

  const warningPanelCls = isDark
    ? 'bg-amber-500/14 border-amber-400/45 text-amber-100'
    : 'bg-amber-50 border-amber-300 text-amber-950';
  const warningTextCls = isDark ? 'text-amber-200' : 'text-amber-800';

  const successPanelCls = isDark
    ? 'bg-emerald-500/14 border-emerald-400/40 text-emerald-100'
    : 'bg-emerald-50 border-emerald-200 text-emerald-950';
  const successTextCls = isDark ? 'text-emerald-200' : 'text-emerald-800';

  const progressPct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.done / progress.total) * 100))
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Soru Bankası JSON Katalog Yönetimi"
    >
      <div className="bg-surface border border-subtle rounded-2xl shadow-xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden min-w-0">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-subtle flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                mode === 'replace'
                  ? isDark
                    ? 'bg-rose-500/20 text-rose-300'
                    : 'bg-rose-100 text-rose-700'
                  : 'bg-accent-soft text-accent'
              }`}
            >
              <FileJson className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-bold text-base sm:text-lg text-primary truncate">
                JSON Kitap Ekle / Değiştir
              </h2>
              <p className="text-xs text-muted truncate">
                Ebeveyn / Koç katalog yönetimi · Ön izleme ve doğrulama zorunludur
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="min-w-[40px] min-h-[40px] rounded-xl text-muted hover:text-primary hover:bg-surface-hover flex items-center justify-center shrink-0 disabled:opacity-40"
            aria-label="Kapat"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1 min-w-0">
          {/* 2-Mode Selector */}
          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wide text-secondary">
              İşlem Modu Seçimi
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {/* Mode 1: Safe Merge */}
              <button
                type="button"
                disabled={saving}
                onClick={() => handleModeSwitch('merge')}
                className={`min-h-[44px] text-left p-3.5 rounded-xl border-2 transition-all flex items-start gap-3 ${
                  mode === 'merge'
                    ? 'border-[var(--accent)] bg-accent-soft/70 shadow-xs'
                    : 'border-subtle bg-surface-muted/40 hover:bg-surface-hover/50'
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                    mode === 'merge'
                      ? 'bg-accent text-[var(--accent-fg)]'
                      : 'bg-surface border border-subtle text-secondary'
                  }`}
                >
                  <Layers className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-bold text-primary">
                      Kitap Ekle / Birleştir
                    </span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[var(--success-soft)] text-[var(--success)]">
                      Veri Korumalı
                    </span>
                  </div>
                  <p className="text-xs text-secondary leading-snug">
                    Mevcut kitaplara yeni kitap ekler veya aynı ID&apos;li kitapların başlık/soru sayısını günceller. Hiçbir kitap ve ilerleme silinmez.
                  </p>
                </div>
              </button>

              {/* Mode 2: Full Replace */}
              <button
                type="button"
                disabled={saving}
                onClick={() => handleModeSwitch('replace')}
                className={`min-h-[44px] text-left p-3.5 rounded-xl border-2 transition-all flex items-start gap-3 ${
                  mode === 'replace'
                    ? isDark
                      ? 'border-rose-400 bg-rose-500/15 shadow-xs'
                      : 'border-rose-500 bg-rose-50 shadow-xs'
                    : 'border-subtle bg-surface-muted/40 hover:bg-surface-hover/50'
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                    mode === 'replace'
                      ? 'bg-rose-600 text-white'
                      : isDark
                        ? 'bg-rose-500/15 text-rose-300 border border-rose-400/30'
                        : 'bg-rose-100 text-rose-700 border border-rose-200'
                  }`}
                >
                  <RefreshCw className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-bold text-primary">
                      Kataloğu Sıfırla ve Değiştir
                    </span>
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${dangerBadgeCls}`}>
                      Tam Değişim
                    </span>
                  </div>
                  <p className="text-xs text-secondary leading-snug">
                    Mevcut tüm soru bankası kataloğunu temizler ve yerine yalnızca yeni JSON setini yükler.
                  </p>
                </div>
              </button>
            </div>
          </div>

          {/* Drag & Drop + File Picker */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!saving) setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`rounded-xl border-2 border-dashed p-4 sm:p-5 text-center transition-colors ${
              isDragging
                ? 'border-[var(--accent)] bg-accent-soft/50'
                : 'border-subtle bg-surface-muted/40'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileInput}
              className="hidden"
            />
            <div className="flex flex-col items-center gap-2">
              <Upload className="w-6 h-6 text-accent" />
              <div className="text-sm font-semibold text-primary break-words max-w-full">
                {fileName
                  ? `Seçilen dosya: ${fileName}`
                  : '.json dosyasını buraya sürükleyin veya seçin'}
              </div>
              <p className="text-xs text-muted max-w-xl">
                Excel-JSON düz satır listesi (<code className="font-mono">[{'{ id, kitap, ders, sinif, unite, test, soruSayisi }'}]</code>) veya hiyerarşik katalog (<code className="font-mono">{'{ books: [...] }'}</code>) desteklenir.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-accent text-[var(--accent-fg)] text-xs sm:text-sm font-semibold hover:opacity-95 inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Upload className="w-4 h-4 shrink-0" />
                  <span>JSON Dosyası Seç</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    triggerJsonDownload(
                      'ornek-soru-bankasi-katalogu.json',
                      getSampleCatalogTemplateJson()
                    )
                  }
                  className="min-h-[42px] px-3.5 py-2 rounded-xl border border-subtle bg-surface text-xs sm:text-sm font-medium text-secondary hover:text-primary hover:bg-surface-hover inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>Örnek Şablon</span>
                </button>
                {rawText && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setRawText('');
                      setFileName(null);
                      setSaveError(null);
                      setConfirmKeyword('');
                    }}
                    className="min-h-[42px] px-3 py-2 rounded-xl border border-subtle bg-surface text-xs sm:text-sm font-medium text-secondary hover:text-primary inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Trash2 className="w-4 h-4 shrink-0" />
                    <span>Temizle</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Direct JSON Paste Area */}
          <div>
            <label
              htmlFor="qb-json-paste"
              className="block text-xs font-semibold text-secondary mb-1.5"
            >
              veya JSON İçeriğini Doğrudan Yapıştırın
            </label>
            <textarea
              id="qb-json-paste"
              value={rawText}
              disabled={saving}
              onChange={(e) => {
                setRawText(e.target.value);
                setSaveError(null);
              }}
              rows={5}
              placeholder='[{"id":"MAT7-ORNEK-U01-T01","kitap":"Örnek Matematik","ders":"Matematik","sinif":7,"unite":"1. Ünite","test":"Test 1","soruSayisi":18}]'
              className="w-full rounded-xl border border-subtle bg-surface px-3 py-2.5 text-xs font-mono text-primary placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-[var(--accent)] disabled:opacity-60"
            />
          </div>

          {/* Validation Errors (Blocking) */}
          {validation && validation.errors.length > 0 && (
            <div className={`rounded-xl border p-3.5 space-y-2 ${dangerPanelCls}`}>
              <div className={`flex items-center gap-2 font-bold text-sm ${dangerTextStrongCls}`}>
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Doğrulama Hatası ({validation.errors.length} sorun — geçerli JSON olmadan işleme devam edilemez)
                </span>
              </div>
              <ul className={`text-xs space-y-1 list-disc pl-5 max-h-40 overflow-y-auto ${dangerSubTextCls}`}>
                {validation.errors.slice(0, 15).map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
                {validation.errors.length > 15 && (
                  <li className="font-semibold">
                    ...ve {validation.errors.length - 15} hata daha.
                  </li>
                )}
              </ul>
            </div>
          )}

          {/* Non-blocking Warnings */}
          {validation && validation.warnings.length > 0 && (
            <div className={`rounded-xl border p-3 space-y-1 ${warningPanelCls}`}>
              {validation.warnings.map((w, i) => (
                <p key={i} className={`text-xs flex items-start gap-2 ${warningTextCls}`}>
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </p>
              ))}
            </div>
          )}

          {/* ===================================================== */}
          {/* DRY-RUN PREVIEW: MODE 1 (SAFE MERGE)                  */}
          {/* ===================================================== */}
          {preview && mode === 'merge' && (
            <div className="rounded-xl border border-subtle bg-surface-muted/40 p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className={`flex items-center gap-2 font-bold text-sm ${successTextCls}`}>
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Ön İzleme Hazır · Kitap Ekle / Birleştir (Veri Korumalı)</span>
                </div>
                <span className="text-[11px] font-medium text-muted">
                  Biçim: {validation?.detectedFormat === 'flat' ? 'Excel-JSON (Düz Liste)' : 'Katalog JSON'}
                </span>
              </div>

              {/* KPI Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="rounded-xl bg-surface border border-subtle p-2.5">
                  <div className="text-[11px] text-muted">Yeni / Güncel Kitap</div>
                  <div className="text-base font-bold text-primary">
                    {formatTRNumber(preview.newBookCount, 0)} yeni
                    {preview.updatedBookCount > 0 && (
                      <span className="text-xs font-semibold text-accent ml-1">
                        · {formatTRNumber(preview.updatedBookCount, 0)} güncel
                      </span>
                    )}
                  </div>
                </div>
                <div className="rounded-xl bg-surface border border-subtle p-2.5">
                  <div className="text-[11px] text-muted">Test Sayısı</div>
                  <div className="text-base font-bold text-primary">
                    {formatTRNumber(preview.incomingStats.testCount, 0)} test
                  </div>
                </div>
                <div className="rounded-xl bg-surface border border-subtle p-2.5">
                  <div className="text-[11px] text-muted">Toplam Soru</div>
                  <div className="text-base font-bold text-primary">
                    {formatTRNumber(preview.incomingStats.totalQuestions, 0)} soru
                  </div>
                </div>
                <div className="rounded-xl bg-surface border border-subtle p-2.5">
                  <div className="text-[11px] text-muted">Eşleşen / Korunan</div>
                  <div className={`text-base font-bold ${successTextCls}`}>
                    {formatTRNumber(preview.matchingExistingTestCount, 0)} test
                  </div>
                </div>
              </div>

              {/* Progress preservation note */}
              <div className={`rounded-xl border p-3 flex items-start gap-2.5 ${successPanelCls}`}>
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="text-xs leading-relaxed space-y-0.5">
                  <p className="font-semibold">
                    Mevcut tüm kitaplar ({formatTRNumber(preview.existingStats.bookCount, 0)} kitap /{' '}
                    {formatTRNumber(preview.existingStats.testCount, 0)} test) ve kullanıcı verileri eksiksiz korunur.
                  </p>
                  <p className="opacity-90">
                    {preview.matchingExistingTestCount > 0
                      ? `Yeni JSON içinde mevcut katalogla aynı ID'ye sahip ${formatTRNumber(
                          preview.matchingExistingTestCount,
                          0
                        )} test bulundu (${formatTRNumber(
                          preview.preservedProgressCount,
                          0
                        )} kayıtlı ilerleme dahil). Bunların çözüldü durumu, D/Y/B sonucu, çözüm süresi ve plan görevleri silinmeden korunacak; yalnızca kitap/test başlığı ve soru sayısı güncellenecektir.`
                      : 'Tüm gelen test ID’leri yenidir; mevcut çözüldü kayıtları, süreler ve plan görevleri aynen korunur.'}
                  </p>
                </div>
              </div>

              {/* Incoming Books Breakdown */}
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {preview.books.map((book) => (
                  <div
                    key={book.id}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs bg-surface border border-subtle rounded-lg px-3 py-2"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <BookOpen className="w-3.5 h-3.5 text-accent shrink-0" />
                      <span className="font-semibold text-primary truncate">{book.name}</span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                          book.status === 'update'
                            ? isDark
                              ? 'bg-sky-500/20 text-sky-200'
                              : 'bg-sky-100 text-sky-800'
                            : 'bg-[var(--success-soft)] text-[var(--success)]'
                        }`}
                      >
                        {book.status === 'update' ? 'Güncelleme' : 'Yeni Kitap'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-muted shrink-0">
                      <span>{book.lesson}</span>
                      <span>·</span>
                      <span>{book.grade}. Sınıf</span>
                      <span>·</span>
                      <span className="font-semibold text-primary">
                        {formatTRNumber(book.testCount, 0)} test / {formatTRNumber(book.questionCount, 0)} soru
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ===================================================== */}
          {/* DRY-RUN PREVIEW: MODE 2 (FULL REPLACE)                */}
          {/* ===================================================== */}
          {preview && mode === 'replace' && (
            <div className="space-y-3.5">
              {/* Impact Comparison Box */}
              <div className={`rounded-xl border-2 p-4 space-y-3 ${dangerPanelCls}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className={`flex items-center gap-2 font-bold text-sm ${dangerTextStrongCls}`}>
                    <ShieldAlert className="w-5 h-5 shrink-0" />
                    <span>Tam Değişim Ön İzlemesi — Eski Katalog Silinecek</span>
                  </div>
                  <span className={`text-[11px] font-bold px-2 py-0.5 rounded ${dangerBadgeCls}`}>
                    Geri Alınamaz (Önce Yedek Önerilir)
                  </span>
                </div>

                {/* Before -> After Summary */}
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-2.5">
                  <div className="rounded-xl bg-surface border border-subtle p-3 text-primary">
                    <div className={`text-[11px] font-bold uppercase tracking-wide ${dangerTextStrongCls}`}>
                      Silinecek Mevcut Katalog
                    </div>
                    <div className="text-base font-bold mt-0.5">
                      {formatTRNumber(preview.existingStats.bookCount, 0)} kitap /{' '}
                      {formatTRNumber(preview.existingStats.testCount, 0)} test
                    </div>
                    <div className="text-xs text-muted">
                      {formatTRNumber(preview.existingStats.totalQuestions, 0)} soru silinecek
                    </div>
                  </div>

                  <div className="hidden sm:flex items-center justify-center">
                    <ArrowRight className={`w-5 h-5 ${dangerTextStrongCls}`} />
                  </div>

                  <div className="rounded-xl bg-surface border border-subtle p-3 text-primary">
                    <div className={`text-[11px] font-bold uppercase tracking-wide ${successTextCls}`}>
                      Yüklenecek Yeni Set
                    </div>
                    <div className="text-base font-bold mt-0.5">
                      {formatTRNumber(preview.incomingStats.bookCount, 0)} kitap /{' '}
                      {formatTRNumber(preview.incomingStats.testCount, 0)} test
                    </div>
                    <div className="text-xs text-muted">
                      {formatTRNumber(preview.incomingStats.totalQuestions, 0)} soru eklenecek
                    </div>
                  </div>
                </div>

                {/* Broken-Link & Progress Impact Summary */}
                <div className="rounded-xl bg-surface/90 border border-subtle p-3 space-y-1.5 text-xs text-primary">
                  <div className="font-bold text-primary">
                    Haftalık Plan, Havuz ve İlerleme Etkisi:
                  </div>
                  <ul className="space-y-1 text-secondary list-disc pl-4">
                    <li>
                      Yeni katalogda karşılığı olmayan tamamlanmamış görev:{' '}
                      <strong className="text-primary">
                        {formatTRNumber(preview.brokenUncompletedTasksCount, 0)} görev
                      </strong>
                      {preview.brokenUncompletedTasksCount > 0 && (
                        <span>
                          {' '}
                          ({formatTRNumber(preview.brokenPlanTasksCount, 0)} Haftalık Plan,{' '}
                          {formatTRNumber(preview.brokenPoolTasksCount, 0)} Havuz)
                        </span>
                      )}
                    </li>
                    <li>
                      Mevcut soru bankası ilerleme / çözüldü kaydı:{' '}
                      <strong className="text-primary">
                        {formatTRNumber(preview.existingProgressCount, 0)} test kaydı
                      </strong>
                      {preview.preservedProgressCount > 0 && (
                        <span>
                          {' '}
                          ({formatTRNumber(preview.preservedProgressCount, 0)} tanesi yeni katalogdaki ID&apos;lerle eşleşiyor)
                        </span>
                      )}
                    </li>
                  </ul>
                </div>

                {/* Collapsible Book Preview List */}
                <div>
                  <button
                    type="button"
                    onClick={() => setShowReplaceBookList((v) => !v)}
                    className={`min-h-[38px] text-xs font-bold underline underline-offset-2 ${dangerTextStrongCls}`}
                  >
                    {showReplaceBookList
                      ? 'Yüklenecek kitap listesini gizle'
                      : `Yüklenecek ${formatTRNumber(preview.books.length, 0)} kitabı incele`}
                  </button>
                  {showReplaceBookList && (
                    <div className="mt-2 space-y-1.5 max-h-44 overflow-y-auto pr-1">
                      {preview.books.map((book) => (
                        <div
                          key={book.id}
                          className="flex flex-wrap items-center justify-between gap-2 text-xs bg-surface border border-subtle rounded-lg px-3 py-2 text-primary"
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <BookOpen className="w-3.5 h-3.5 text-accent shrink-0" />
                            <span className="font-semibold truncate">{book.name}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-muted shrink-0">
                            <span>{book.lesson}</span>
                            <span>·</span>
                            <span>{book.grade}. Sınıf</span>
                            <span>·</span>
                            <span className="font-semibold text-primary">
                              {formatTRNumber(book.testCount, 0)} test / {formatTRNumber(book.questionCount, 0)} soru
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Explicit Reassurance Banner */}
              <div className={`rounded-xl border p-3.5 flex items-start gap-2.5 ${successPanelCls}`}>
                <ShieldCheck className="w-5 h-5 shrink-0 mt-0.5" />
                <div className="text-xs leading-relaxed">
                  <span className="font-bold">Diğer tüm verileriniz güvende: </span>
                  Deneme &amp; Analiz, Okul Yazılıları, Okunan Kitaplar, LGS Cephaneliği ve geçmiş Çalışma &amp; Okuma kayıtları silinmez.
                </div>
              </div>

              {/* Quick Backup Shortcut */}
              <div className="rounded-xl border border-subtle bg-surface-muted/50 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-primary">
                    İşlemden önce tam yedek almak ister misiniz?
                  </div>
                  <p className="text-[11px] text-muted">
                    Tüm uygulama verilerinizi tek tıkla JSON yedek dosyası olarak cihazınıza indirebilirsiniz.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleDownloadBackup}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl border border-subtle bg-surface text-xs font-bold text-primary hover:bg-surface-hover inline-flex items-center gap-2 shrink-0 disabled:opacity-50"
                >
                  <Download className="w-4 h-4 text-accent shrink-0" />
                  <span>
                    {backupDownloaded ? 'JSON Yedeği İndirildi ✓' : 'Önce JSON Yedeği İndir'}
                  </span>
                </button>
              </div>

              {/* 2 Cleanup Checkboxes */}
              <div className="rounded-xl border border-subtle bg-surface p-3.5 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wide text-secondary">
                  Temizlik Seçenekleri
                </div>

                <label className="flex items-start gap-3 cursor-pointer min-h-[44px] py-1">
                  <input
                    type="checkbox"
                    checked={resetProgress}
                    disabled={saving}
                    onChange={(e) => setResetProgress(e.target.checked)}
                    className="mt-1 w-4 h-4 rounded accent-[var(--accent)] shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-semibold text-primary">
                      Eski soru bankası ilerleme / çözüldü kayıtlarını da sıfırla
                    </div>
                    <p className="text-[11px] text-muted leading-snug mt-0.5">
                      {resetProgress
                        ? 'Tüm eski soru bankası ilerleme kayıtları temizlenir ve yeni set tertemiz başlar.'
                        : 'İşaretli değilse, yalnızca yeni JSON içinde birebir aynı test ID’sine sahip ilerleme kayıtları korunur; karşılığı olmayan eski kayıtlar temizlenir.'}
                    </p>
                  </div>
                </label>

                <label className="flex items-start gap-3 cursor-pointer min-h-[44px] py-1 border-t border-subtle pt-3">
                  <input
                    type="checkbox"
                    checked={removeBrokenTasks}
                    disabled={saving}
                    onChange={(e) => setRemoveBrokenTasks(e.target.checked)}
                    className="mt-1 w-4 h-4 rounded accent-[var(--accent)] shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-semibold text-primary">
                      Yeni katalogda bulunmayan tamamlanmamış soru bankası görevlerini plandan/havuzdan temizle
                    </div>
                    <p className="text-[11px] text-muted leading-snug mt-0.5">
                      {removeBrokenTasks
                        ? `Yeni katalogda karşılığı olmayan ${formatTRNumber(
                            preview.brokenUncompletedTasksCount,
                            0
                          )} tamamlanmamış görev Haftalık Plan ve Havuz’dan temizlenir.`
                        : 'İşaretli değilse görevler silinmez; kırık test bağlantısı kaldırılarak serbest göreve dönüştürülür.'}
                    </p>
                  </div>
                </label>
              </div>

              {/* SIFIRLA Confirmation Input */}
              <div className={`rounded-xl border p-3.5 space-y-2 ${warningPanelCls}`}>
                <label
                  htmlFor="qb-replace-confirm-input"
                  className={`block text-xs font-bold ${warningTextCls}`}
                >
                  Tam değişimi onaylamak için aşağıya <span className="font-mono underline">SIFIRLA</span> yazın:
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id="qb-replace-confirm-input"
                    type="text"
                    value={confirmKeyword}
                    disabled={saving}
                    autoComplete="off"
                    spellCheck={false}
                    onChange={(e) => setConfirmKeyword(e.target.value)}
                    placeholder="SIFIRLA"
                    className="min-h-[44px] w-full sm:w-56 rounded-xl border border-subtle bg-surface px-3.5 py-2 text-sm font-mono font-bold tracking-wider text-primary placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                  {isReplaceConfirmed ? (
                    <span className={`text-xs font-bold inline-flex items-center gap-1 ${successTextCls}`}>
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      Onay metni doğrulandı
                    </span>
                  ) : (
                    <span className="text-xs text-muted">
                      Onay metni girilmeden değişim butonu aktif olmaz.
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Live Execution Progress */}
          {saving && progress && (
            <div className="rounded-xl border border-subtle bg-surface-muted/70 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-primary">
                <div className="flex items-center gap-2 min-w-0">
                  <Loader2 className="w-4 h-4 animate-spin text-accent shrink-0" />
                  <span className="truncate">{progress.label}</span>
                </div>
                <span className="font-mono shrink-0">
                  {formatTRNumber(progress.done, 0)}/{formatTRNumber(progress.total, 0)}
                </span>
              </div>
              <div className="h-2 rounded-full bg-surface overflow-hidden border border-subtle">
                <div
                  className="h-full bg-accent transition-all duration-200"
                  style={{ width: `${Math.max(8, progressPct)}%` }}
                />
              </div>
            </div>
          )}

          {/* Runtime Save Error */}
          {saveError && (
            <div className={`rounded-xl border p-3.5 text-xs flex items-start gap-2.5 ${dangerPanelCls}`}>
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{saveError}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-subtle bg-surface-muted/30 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {isValidJson && (
              <button
                type="button"
                disabled={saving}
                onClick={handleDownloadMergedJson}
                className="min-h-[42px] px-3 py-2 rounded-xl border border-subtle bg-surface text-xs font-semibold text-secondary hover:text-primary hover:bg-surface-hover inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {mode === 'replace' ? 'Yeni catalog.json İndir' : 'Birleşik catalog.json İndir'}
                </span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-subtle bg-surface text-sm font-semibold text-secondary hover:text-primary disabled:opacity-50"
            >
              Vazgeç
            </button>

            {mode === 'merge' ? (
              <button
                type="button"
                disabled={!canSubmit}
                onClick={handleExecuteImport}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-accent text-[var(--accent-fg)] text-sm font-semibold hover:opacity-95 disabled:opacity-45 inline-flex items-center gap-2"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
                <span>
                  {saving
                    ? 'Kaydediliyor...'
                    : isCloudMode
                      ? 'Onayla ve Buluta Ekle / Birleştir'
                      : 'Onayla ve Kataloğa Ekle / Birleştir'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                disabled={!canSubmit}
                onClick={handleExecuteImport}
                className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-bold disabled:opacity-40 inline-flex items-center gap-2 transition-colors ${dangerBtnCls}`}
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <RefreshCw className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {saving ? 'Değiştiriliyor...' : 'Eskiyi Sil ve Yeni Seti Yükle'}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
