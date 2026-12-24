import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  CloudUpload,
  Download,
  FileJson,
  FileSpreadsheet,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import { QuestionBankBook } from '../types';
import {
  buildMergedCatalogJson,
  getSampleCatalogTemplateJson,
  parseAndValidateCatalogJson,
  saveBooksToCatalog,
  triggerJsonDownload,
} from '../services/questionBankService';
import { getSubjectBadgeStyle } from '../utils/calculations';

interface QuestionBankImportModalProps {
  isOpen: boolean;
  existingBooks: QuestionBankBook[];
  isCloudMode: boolean;
  onClose: () => void;
  onBooksSaved: (mergedBooks: QuestionBankBook[], importedCount: number) => void;
}

export const QuestionBankImportModal: React.FC<QuestionBankImportModalProps> = ({
  isOpen,
  existingBooks,
  isCloudMode,
  onClose,
  onBooksSaved,
}) => {
  const [rawJson, setRawJson] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [downloadSuccess, setDownloadSuccess] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const validation = useMemo(() => {
    if (!rawJson.trim()) return null;
    return parseAndValidateCatalogJson(rawJson);
  }, [rawJson]);

  if (!isOpen) return null;

  const isValid = Boolean(
    validation && validation.errors.length === 0 && validation.books.length > 0
  );

  const handleFileRead = (file: File) => {
    setSaveError(null);
    setDownloadSuccess(null);
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setRawJson(content);
    };
    reader.onerror = () => {
      setSaveError('Dosya okunamadı. Lütfen geçerli bir UTF-8 JSON dosyası seçin.');
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      handleFileRead(file);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleFileRead(file);
    }
    e.target.value = '';
  };

  const handleSaveCloud = async () => {
    if (!validation || !isValid) return;
    setSaving(true);
    setSaveError(null);
    try {
      const merged = await saveBooksToCatalog(
        validation.books,
        existingBooks,
        isCloudMode
      );
      onBooksSaved(merged, validation.books.length);
      setRawJson('');
      setFileName(null);
      onClose();
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : 'Kitap kataloğu kaydedilirken beklenmeyen bir hata oluştu.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadMerged = () => {
    if (!validation || !isValid) return;
    const json = buildMergedCatalogJson(existingBooks, validation.books);
    triggerJsonDownload('catalog.json', json);
    setDownloadSuccess(
      'Birleşik catalog.json indirildi. Depoda public/data/questionBanks/catalog.json konumuna yerleştirerek statik katalog olarak yayınlayabilirsiniz.'
    );
  };

  const handleDownloadSample = () => {
    triggerJsonDownload('ornek-soru-bankasi-katalogu.json', getSampleCatalogTemplateJson());
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qb-import-title"
    >
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl bg-surface border border-subtle shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-subtle flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-accent-soft text-accent flex items-center justify-center shrink-0">
              <FileJson className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="qb-import-title"
                className="font-display font-bold text-lg text-primary truncate"
              >
                Kitap Kataloğu JSON İçe Aktar
              </h2>
              <p className="text-xs sm:text-sm text-secondary truncate">
                Yalnızca katalog yapısı (kitap, ünite, test) alınır; tüm testler temiz başlar.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="min-w-[40px] min-h-[40px] rounded-lg inline-flex items-center justify-center text-muted hover:text-primary hover:bg-surface-hover shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {/* Format info & sample button */}
          <div className="rounded-xl bg-surface-muted/70 border border-subtle p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs sm:text-sm text-secondary space-y-1">
              <div className="font-semibold text-primary flex items-center gap-1.5">
                <FileSpreadsheet className="w-4 h-4 text-accent shrink-0" />
                <span>Desteklenen 2 Format (Otomatik Tanınır)</span>
              </div>
              <p className="leading-relaxed">
                1) Excel-JSON düz satır dizisi (
                <code className="font-mono text-xs text-primary">
                  id, kitap, ders, sinif, unite, test, soruSayisi, seviye?
                </code>
                ) · 2) Hiyerarşik{' '}
                <code className="font-mono text-xs text-primary">
                  {'{ "books": [...] }'}
                </code>{' '}
                kataloğu.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadSample}
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-subtle bg-surface text-xs sm:text-sm font-medium text-primary hover:bg-surface-hover inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4 text-accent shrink-0" />
              <span>Örnek Şablon İndir</span>
            </button>
          </div>

          {/* Drag & Drop + File Picker */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`cursor-pointer rounded-xl border-2 border-dashed p-5 text-center transition-colors ${
              isDragging
                ? 'border-accent bg-accent-soft/60'
                : 'border-subtle hover:border-accent/60 bg-surface-muted/40'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="hidden"
            />
            <Upload className="w-7 h-7 mx-auto text-accent mb-2" />
            <div className="text-sm font-semibold text-primary">
              {fileName ? `Seçili dosya: ${fileName}` : 'JSON dosyasını buraya sürükleyin veya seçin'}
            </div>
            <p className="text-xs text-muted mt-1">
              Kitap kataloğu ana veri belgesine (ortakAlan) değil, ayrı{' '}
              <span className="font-mono">soruBankalari</span> koleksiyonuna kaydedilir.
            </p>
          </div>

          {/* Paste JSON textarea */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="qb-json-textarea"
                className="text-xs sm:text-sm font-medium text-secondary"
              >
                veya JSON metnini doğrudan yapıştırın:
              </label>
              {rawJson && (
                <button
                  type="button"
                  onClick={() => {
                    setRawJson('');
                    setFileName(null);
                    setSaveError(null);
                    setDownloadSuccess(null);
                  }}
                  className="text-xs text-muted hover:text-primary underline"
                >
                  Temizle
                </button>
              )}
            </div>
            <textarea
              id="qb-json-textarea"
              value={rawJson}
              onChange={(e) => {
                setRawJson(e.target.value);
                setSaveError(null);
                setDownloadSuccess(null);
              }}
              rows={6}
              placeholder='[{"id":"FEN7-SK-U01-T01","kitap":"Soru Kalesi Fen 7","ders":"Fen","sinif":7,"unite":"1. Ünite","test":"Test 1","soruSayisi":16,"seviye":"Orta"}]'
              className="w-full rounded-xl border border-subtle bg-canvas px-3 py-2.5 text-xs sm:text-sm font-mono text-primary placeholder:text-muted/70 focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
          </div>

          {/* Live Validation Summary */}
          {validation && (
            <div className="space-y-3">
              {/* Stats Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-xl bg-surface-muted/70 border border-subtle p-3">
                  <div className="text-xs text-muted">Kitap</div>
                  <div className="font-mono text-lg font-bold text-primary mt-0.5">
                    {validation.stats.bookCount}
                  </div>
                </div>
                <div className="rounded-xl bg-surface-muted/70 border border-subtle p-3">
                  <div className="text-xs text-muted">Ünite</div>
                  <div className="font-mono text-lg font-bold text-primary mt-0.5">
                    {validation.stats.unitCount}
                  </div>
                </div>
                <div className="rounded-xl bg-surface-muted/70 border border-subtle p-3">
                  <div className="text-xs text-muted">Test</div>
                  <div className="font-mono text-lg font-bold text-primary mt-0.5">
                    {validation.stats.testCount}
                  </div>
                </div>
                <div className="rounded-xl bg-surface-muted/70 border border-subtle p-3">
                  <div className="text-xs text-muted">Toplam Soru</div>
                  <div className="font-mono text-lg font-bold text-primary mt-0.5">
                    {validation.stats.totalQuestions}
                  </div>
                </div>
              </div>

              {/* Warnings */}
              {validation.warnings.length > 0 && (
                <div
                  className="rounded-xl border p-3.5 text-xs sm:text-sm space-y-1"
                  style={{
                    backgroundColor: 'var(--warning-soft)',
                    borderColor: 'var(--warning)',
                    color: 'var(--warning)',
                  }}
                >
                  <div className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Bilgilendirme</span>
                  </div>
                  <ul className="list-disc pl-5 space-y-0.5">
                    {validation.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Errors */}
              {validation.errors.length > 0 ? (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs sm:text-sm text-rose-700 dark:text-rose-300 space-y-1.5">
                  <div className="font-semibold flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>
                      Doğrulama Hatası ({validation.errors.length} sorun — kayıt engellendi)
                    </span>
                  </div>
                  <ul className="list-disc pl-5 space-y-1 max-h-40 overflow-y-auto">
                    {validation.errors.slice(0, 50).map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                    {validation.errors.length > 50 && (
                      <li className="font-medium">
                        ... ve {validation.errors.length - 50} hata daha.
                      </li>
                    )}
                  </ul>
                </div>
              ) : (
                <div
                  className="rounded-xl border p-3.5 space-y-2.5"
                  style={{
                    backgroundColor: 'var(--success-soft)',
                    borderColor: 'var(--success)',
                  }}
                >
                  <div
                    className="text-xs sm:text-sm font-semibold flex items-center gap-1.5"
                    style={{ color: 'var(--success)' }}
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      Doğrulama başarılı (
                      {validation.detectedFormat === 'flat'
                        ? 'Excel-JSON Düz Tablo'
                        : 'Hiyerarşik Katalog'}
                      )
                    </span>
                  </div>
                  <div className="space-y-1.5 max-h-44 overflow-y-auto">
                    {validation.books.map((book) => {
                      const badge = getSubjectBadgeStyle(book.lesson);
                      const testCnt = book.units.reduce((s, u) => s + u.tests.length, 0);
                      const qCnt = book.units.reduce(
                        (s, u) => s + u.tests.reduce((qs, t) => qs + t.questionCount, 0),
                        0
                      );
                      const willOverride = existingBooks.some((eb) => eb.id === book.id);
                      return (
                        <div
                          key={book.id}
                          className="rounded-lg bg-surface/90 border border-subtle px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-primary truncate">
                              {book.name}
                            </div>
                            <div className="text-xs text-muted font-mono">
                              ID: {book.id}
                              {willOverride ? ' · Mevcut kaydı günceller' : ''}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className="px-2 py-0.5 rounded-md text-xs font-medium border"
                              style={{
                                backgroundColor: badge.bg,
                                color: badge.text,
                                borderColor: badge.border,
                              }}
                            >
                              {book.lesson}
                            </span>
                            <span className="px-2 py-0.5 rounded-md text-xs font-medium bg-surface-muted text-secondary">
                              {book.grade}. Sınıf
                            </span>
                            <span className="px-2 py-0.5 rounded-md text-xs font-medium bg-surface-muted text-secondary">
                              {book.level}
                            </span>
                            <span className="font-mono text-xs text-secondary">
                              {testCnt} test · {qCnt} soru
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Save Error / Download Success */}
          {saveError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs sm:text-sm text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{saveError}</span>
            </div>
          )}

          {downloadSuccess && (
            <div
              className="rounded-xl border p-3.5 text-xs sm:text-sm flex items-start gap-2"
              style={{
                backgroundColor: 'var(--info-soft)',
                borderColor: 'var(--info)',
                color: 'var(--info)',
              }}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{downloadSuccess}</span>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-4 sm:px-6 py-4 border-t border-subtle bg-surface-muted/40 flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-4 py-2 rounded-lg border border-subtle bg-surface text-sm font-medium text-secondary hover:text-primary hover:bg-surface-hover"
          >
            Vazgeç
          </button>
          <button
            type="button"
            disabled={!isValid || saving}
            onClick={handleDownloadMerged}
            className="min-h-[42px] px-4 py-2 rounded-lg border border-subtle bg-surface text-sm font-semibold text-primary hover:bg-surface-hover disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4 text-accent shrink-0" />
            <span>Birleşik catalog.json İndir</span>
          </button>
          <button
            type="button"
            disabled={!isValid || saving}
            onClick={handleSaveCloud}
            className="min-h-[42px] px-4 py-2 rounded-lg bg-accent text-[var(--accent-fg)] text-sm font-semibold hover:opacity-95 disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <CloudUpload className="w-4 h-4 shrink-0" />
            )}
            <span>
              {isCloudMode
                ? 'Hemen Kullan (Buluta Kaydet)'
                : 'Hemen Kullan (Yerel Kataloğa Kaydet)'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
