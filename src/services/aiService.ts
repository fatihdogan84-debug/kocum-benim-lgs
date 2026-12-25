import { GoogleGenAI } from '@google/genai';
import {
  AiDraftWeeklyPlan,
  AiExamPlanResponse,
  AppData,
  ChatMessage,
  MockExam,
  ParsedQuickEntry,
  UserRole,
  WrittenExam,
} from '../types';
import {
  buildAnonymizedCoachContext,
  computeTieredExamPriority,
  getTodayISO,
} from '../utils/calculations';
import { getStoredGeminiApiKey } from './storageService';

const MODEL_NAME = 'gemini-helium';
const MISSING_KEY_ERROR = "Ayarlar'dan Gemini API anahtarı ekleyin";

const COACH_BASE_RULES = `Sen "KOÇum Benim" uygulamasının deneyimli, yapıcı, sakin ve olgun (çocuksu olmayan) 7. sınıf LGS 2028 hazırlık ve çalışma koçusun.
KESİN KURALLAR:
1. Asla "tahmini LGS yüzdelik dilimi" veya "LGS puanı" hesaplama ya da tahmin etme. 7. sınıfta bunun yanıltıcı olduğunu bil.
2. Çok soru çözmeyi değil; Hata Kök Nedeni Analizi, Soru Başına Harcanan Süre / Hız (Pace), Okul Yazılı Başarısı (MEB açık uçlu formatı) ve Sürdürülebilir Çalışma/Okuma İstikrarını ön planda tut.
3. Suçlayıcı veya kaygı artırıcı dil kullanma; somut, çözüm odaklı, yaşa uygun Türkçe rehberlik sun.
4. Veriler tamamen anonimdir; kişisel kimlik bilgisi sorma.`;

function getBrowserAiClient(): GoogleGenAI {
  const apiKey = getStoredGeminiApiKey();
  if (!apiKey) {
    throw new Error(MISSING_KEY_ERROR);
  }
  return new GoogleGenAI({ apiKey });
}

function normalizeGeminiError(error: unknown): Error {
  const rawMessage = error instanceof Error ? error.message : String(error || '');
  const lower = rawMessage.toLowerCase();

  if (rawMessage.includes(MISSING_KEY_ERROR)) {
    return new Error(MISSING_KEY_ERROR);
  }
  if (
    (typeof navigator !== 'undefined' && navigator.onLine === false) ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('load failed') ||
    lower.includes('network request failed') ||
    lower.includes('err_internet_disconnected')
  ) {
    return new Error(
      'İnternet bağlantısı kurulamadı. Bağlantınızı kontrol edip tekrar deneyin.'
    );
  }
  if (
    rawMessage.includes('401') ||
    lower.includes('unauthenticated') ||
    lower.includes('invalid authentication')
  ) {
    return new Error(
      "Gemini API anahtarı doğrulanamadı. Lütfen Ayarlar > Gelişmiş / Yerel Yapay Zeka Bağlantısı bölümünden anahtarınızı kontrol edin."
    );
  }
  if (
    rawMessage.includes('403') ||
    rawMessage.includes('400') ||
    lower.includes('permission_denied') ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('forbidden')
  ) {
    return new Error(
      "Gemini API anahtarı geçersiz veya yetkisiz görünüyor. Lütfen Ayarlar bölümünden anahtarınızı kontrol edin."
    );
  }
  if (
    rawMessage.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit')
  ) {
    return new Error(
      'Gemini API kullanım kotasına ulaşıldı. Birkaç dakika bekleyip tekrar deneyebilirsiniz.'
    );
  }
  return new Error(
    'Yapay zeka yanıtı şu an alınamadı. Lütfen birkaç saniye sonra tekrar deneyin.'
  );
}

function safeParseJson<T>(raw: string | undefined, fallback: T): T {
  const text = (raw || '').trim();
  if (!text) return fallback;
  const cleaned = text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  return JSON.parse(cleaned) as T;
}

export const aiService = {
  hasApiKey(): boolean {
    return Boolean(getStoredGeminiApiKey());
  },

  async parseQuickEntry(text: string): Promise<ParsedQuickEntry> {
    if (!text || text.trim().length < 3) {
      throw new Error('Lütfen ayrıştırılacak bir çalışma açıklaması yazın.');
    }
    try {
      const ai = getBrowserAiClient();
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        store: false,
        system_instruction: `${COACH_BASE_RULES}
Görevin: Kullanıcının serbest metin olarak yazdığı çalışma ve kitap okuma cümlesini yapılandırılmış JSON verisine dönüştürmek.
- Ders seçenekleri sadece şunlardan biri olabilir: "Matematik", "Türkçe", "Fen Bilimleri", "Sosyal Bilgiler / İnkılap", "Din Kültürü", "İngilizce", "Almanca", "Paragraf/Mantık", "Diğer".
- Çalışma Türü sadece şunlardan biri olabilir: "Test / Soru Çözümü", "Yazılı Hazırlık / Açık Uçlu", "Konu Tekrarı".
- Eğer çalışma türü "Yazılı Hazırlık / Açık Uçlu" veya "Konu Tekrarı" ise soru sayısı, doğru, yanlış ve boş değerlerini 0, errorCauses alanını boş dizi [] döndür.
- Hata kök nedenleri sadece şunlardan seçilebilir: "Bilgi Eksiği", "Okuma / Paragraf Hatası", "İşlem / Dikkat Hatası", "Yeni Nesil Yorum", "Süre Yetmedi".
- Eğer kullanıcı sadece toplam soru ve yanlış verdiyse, doğru sayısını (toplam - yanlış - boş) olarak hesapla. Boş belirtilmediyse 0 al.
- Kitap okuma geçtiyse readingEntries dizisine ekle; kitap adı verilmediyse "Genel Okuma" yaz, süre verilmediyse sayfa başına ~1 dakika tahmin et.`,
        input: `Kullanıcı metni: "${text.trim()}"`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              studyEntries: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    studyType: {
                      type: 'string',
                      enum: [
                        'Test / Soru Çözümü',
                        'Yazılı Hazırlık / Açık Uçlu',
                        'Konu Tekrarı',
                      ],
                    },
                    subject: {
                      type: 'string',
                      enum: [
                        'Matematik',
                        'Türkçe',
                        'Fen Bilimleri',
                        'Sosyal Bilgiler / İnkılap',
                        'Din Kültürü',
                        'İngilizce',
                        'Almanca',
                        'Paragraf/Mantık',
                        'Diğer',
                      ],
                    },
                    topic: { type: 'string' },
                    durationMinutes: { type: 'integer' },
                    totalQuestions: { type: 'integer' },
                    correct: { type: 'integer' },
                    wrong: { type: 'integer' },
                    blank: { type: 'integer' },
                    errorCauses: {
                      type: 'array',
                      items: {
                        type: 'string',
                        enum: [
                          'Bilgi Eksiği',
                          'Okuma / Paragraf Hatası',
                          'İşlem / Dikkat Hatası',
                          'Yeni Nesil Yorum',
                          'Süre Yetmedi',
                        ],
                      },
                    },
                    lessonsLearned: {
                      type: 'array',
                      items: { type: 'string' },
                    },
                  },
                  required: [
                    'studyType',
                    'subject',
                    'topic',
                    'durationMinutes',
                    'totalQuestions',
                    'correct',
                    'wrong',
                    'blank',
                    'errorCauses',
                  ],
                },
              },
              readingEntries: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    bookTitle: { type: 'string' },
                    pages: { type: 'integer' },
                    durationMinutes: { type: 'integer' },
                    notes: { type: 'string' },
                  },
                  required: ['bookTitle', 'pages', 'durationMinutes'],
                },
              },
              summaryNote: { type: 'string' },
            },
            required: ['studyEntries', 'readingEntries'],
          },
        },
      });

      return safeParseJson<ParsedQuickEntry>(interaction.output_text, {
        studyEntries: [],
        readingEntries: [],
      });
    } catch (error) {
      throw normalizeGeminiError(error);
    }
  },

  async generateWeeklyReport(data: AppData, role: UserRole): Promise<string> {
    try {
      const ai = getBrowserAiClient();
      const context = buildAnonymizedCoachContext(data);
      const audienceNote =
        role === 'coach'
          ? 'Yanıtı ebeveyn/koç perspektifiyle yaz; öğrenciyle nasıl yapıcı bir geri bildirim görüşmesi yapılabileceğine dair net öneriler ver.'
          : 'Yanıtı 7. sınıf öğrencisine doğrudan hitap eden olgun, destekleyici ve net bir dille yaz.';

      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        store: false,
        system_instruction: `${COACH_BASE_RULES}
${audienceNote}
Çıktıyı şu 4 temiz başlık altında, maddeli ve öz (toplam 300-450 kelime) oluştur:
1. Hız (Pace) ve Verimlilik Analizi
2. Hata Kök Nedeni ve Çıkarılan Dersler (topLessonsLearned verisindeki tekrarlayan alışkanlıkları özellikle değerlendir)
3. Yaklaşan Yazılılar ve Enerji Dengesi
4. Önümüzdeki 7 Gün İçin 3 Somut Aksiyon`,
        input: `Son 14 günün anonim çalışma, hız, hata kök nedeni, yanlıştan çıkarılan dersler, enerji ve yazılı metrikleri:\n${JSON.stringify(context, null, 2)}`,
      });

      return (interaction.output_text || '').trim();
    } catch (error) {
      throw normalizeGeminiError(error);
    }
  },

  async generateWeeklyPlan(
    data: AppData,
    customNote?: string
  ): Promise<AiDraftWeeklyPlan> {
    try {
      const ai = getBrowserAiClient();
      const context = buildAnonymizedCoachContext(data);
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        store: false,
        system_instruction: `${COACH_BASE_RULES}
Görevin: Eksik konulara, soru hızı darboğazlarına, seçilen dinlenme gününe VE takvimdeki yaklaşan okul yazılılarına göre dengeli bir gelecek hafta program taslağı (JSON) üretmek.
- Yaklaşan okul yazılısı (özellikle 14 gün içindeyse) varsa test soru yükünü dengele, yazılı konularına yönelik MEB açık uçlu / konu tekrarı görevlerine ağırlık ver ve bu görevlerde isWrittenExamPrep: true yap.
- Kullanıcının seçtiği dinlenme gününe (selectedWeeklyRestDays) ağır görev koyma; en fazla hafif okuma ya da hiç görev koyma.
- Toplamda 10 ila 14 adet gerçekçi, 7. sınıf temposuna uygun görev üret.
- day alanı mutlaka şu değerlerden biri olsun: "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar".
- subject alanı mutlaka şu değerlerden biri olsun: "Matematik", "Türkçe", "Fen Bilimleri", "Sosyal Bilgiler / İnkılap", "Din Kültürü", "İngilizce", "Almanca", "Paragraf/Mantık", "Diğer".`,
        input: `Anonim metrikler ve yazılı takvimi:\n${JSON.stringify(context, null, 2)}\n${
          customNote ? `Ek kullanıcı tercihi: ${customNote}` : ''
        }`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              rationale: { type: 'string' },
              restDayRecommendation: {
                type: 'string',
                enum: [
                  'Pazartesi',
                  'Salı',
                  'Çarşamba',
                  'Perşembe',
                  'Cuma',
                  'Cumartesi',
                  'Pazar',
                ],
              },
              tasks: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    day: {
                      type: 'string',
                      enum: [
                        'Pazartesi',
                        'Salı',
                        'Çarşamba',
                        'Perşembe',
                        'Cuma',
                        'Cumartesi',
                        'Pazar',
                      ],
                    },
                    subject: {
                      type: 'string',
                      enum: [
                        'Matematik',
                        'Türkçe',
                        'Fen Bilimleri',
                        'Sosyal Bilgiler / İnkılap',
                        'Din Kültürü',
                        'İngilizce',
                        'Almanca',
                        'Paragraf/Mantık',
                        'Diğer',
                      ],
                    },
                    title: { type: 'string' },
                    estimatedMinutes: { type: 'integer' },
                    targetQuestions: { type: 'integer' },
                    isWrittenExamPrep: { type: 'boolean' },
                  },
                  required: [
                    'day',
                    'subject',
                    'title',
                    'estimatedMinutes',
                    'isWrittenExamPrep',
                  ],
                },
              },
            },
            required: ['rationale', 'tasks'],
          },
        },
      });

      return safeParseJson<AiDraftWeeklyPlan>(interaction.output_text, {
        rationale: '',
        tasks: [],
      });
    } catch (error) {
      throw normalizeGeminiError(error);
    }
  },

  async generateExamPlan(
    exams: WrittenExam[],
    mockExams: MockExam[] = []
  ): Promise<AiExamPlanResponse> {
    if (!exams.length) {
      throw new Error('Lütfen plan üretilecek en az bir yazılı seçin.');
    }
    try {
      const ai = getBrowserAiClient();
      const todayDate = getTodayISO();
      const sanitizedExams = exams.map((e) => {
        const tiered = computeTieredExamPriority(e, mockExams, todayDate);
        return {
          id: e.id,
          subject: e.subject,
          examName: e.examName,
          date: e.date,
          daysRemaining: tiered.daysLeft,
          topics: e.topics,
          priority: tiered.level,
          prepCompletionPct: tiered.prepPct,
        };
      });

      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        store: false,
        system_instruction: `${COACH_BASE_RULES}
Görevin: Seçilen okul yazılı(lar)ı için MEB açık uçlu sınav formatına uygun, bugünün tarihi (${todayDate}) ile yazılı tarihi arasına dengeli dağıtılmış gün gün çalışma planı (JSON) oluşturmak.
- Her yazılı kademeli öncelik derecesiyle gönderilir (Kritik > Yüksek > Orta > Normal): "Kritik" ve "Yüksek" öncelikli yazılılara daha erken başlangıç ve daha fazla çalışma/soru adımı ayır; "Orta" ve "Normal" yazılılara daha hafif, dengeli tempo ver.
- Her yazılı için kalan gün sayısına göre 3 ila 6 net adım oluştur: (1) Defter / konu özeti tekrarı, (2) MEB örnek senaryo & açık uçlu soru çözümü, (3) Yanlış/zor soru & kavram tekrarı, (4) Sınavdan bir gün önce hafif genel prova.
- Tarihler YYYY-MM-DD formatında, bugünün tarihi ile yazılıdan bir gün öncesi arasında olmalı.
- Her adım için examId alanını gönderilen yazılı id'si ile birebir eşleştir.`,
        input: `Bugünün tarihi: ${todayDate}\nYazılılar:\n${JSON.stringify(sanitizedExams, null, 2)}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              strategySummary: { type: 'string' },
              examPlans: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    examId: { type: 'string' },
                    examLabel: { type: 'string' },
                    steps: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          date: { type: 'string' },
                          title: { type: 'string' },
                          focusType: {
                            type: 'string',
                            enum: [
                              'Konu Tekrarı',
                              'MEB Açık Uçlu',
                              'Yanlış & Zor Soru',
                              'Genel Prova',
                            ],
                          },
                          estimatedMinutes: { type: 'integer' },
                        },
                        required: [
                          'date',
                          'title',
                          'focusType',
                          'estimatedMinutes',
                        ],
                      },
                    },
                  },
                  required: ['examId', 'examLabel', 'steps'],
                },
              },
            },
            required: ['strategySummary', 'examPlans'],
          },
        },
      });

      return safeParseJson<AiExamPlanResponse>(interaction.output_text, {
        strategySummary: '',
        examPlans: [],
      });
    } catch (error) {
      throw normalizeGeminiError(error);
    }
  },

  async sendCoachChat(
    message: string,
    history: ChatMessage[],
    data: AppData,
    role: UserRole
  ): Promise<string> {
    if (!message || !message.trim()) {
      throw new Error('Lütfen bir soru yazın.');
    }
    try {
      const ai = getBrowserAiClient();
      const context = buildAnonymizedCoachContext(data);
      const roleGuidance =
        role === 'coach'
          ? 'Şu an seninle konuşan kişi öğrencinin ebeveyni/koçu. Stratejik, dengeli ve rehberlik odaklı yanıt ver.'
          : 'Şu an seninle konuşan kişi 7. sınıf öğrencisi. Olgun, motive edici ve net adımlarla yanıt ver.';

      const recentHistory = (history || []).slice(-8);
      const formattedHistory = recentHistory
        .map((m) => `${m.role === 'user' ? 'Kullanıcı' : 'Koç'}: ${m.text}`)
        .join('\n');

      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        store: false,
        system_instruction: `${COACH_BASE_RULES}
${roleGuidance}
Mevcut anonim istatistikler ve yazılı takvimi bağlamı:
${JSON.stringify(context ?? {}, null, 2)}`,
        input: formattedHistory
          ? `Önceki konuşma özeti:\n${formattedHistory}\n\nYeni soru: ${message.trim()}`
          : message.trim(),
      });

      return (interaction.output_text || '').trim();
    } catch (error) {
      throw normalizeGeminiError(error);
    }
  },

  async generateMotivationQuote(
    excludeAuthors?: string[]
  ): Promise<{ text: string; author: string }> {
    try {
      const ai = getBrowserAiClient();
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        store: false,
        system_instruction: `${COACH_BASE_RULES}
Görevin: 7. sınıf öğrencisi için klişe olmayan, emek, disiplin, sabır, pes etmeme veya istikrar vurgulu, GERÇEK VE DOĞRULANABİLİR bir Türkçe motivasyon sözü önermek.
KESİN KURAL: Kaynağı belirsiz bir söze asla uydurma yazar adı yazma. Yalnızca ünlü bilim insanı, yazar, düşünür veya sporculara (Örn: Aziz Sancar, Cahit Arf, Mustafa Kemal Atatürk, Marie Curie, Albert Einstein, Thomas Edison, Seneca, Konfüçyüs, Benjamin Franklin, Aristoteles, Isaac Newton, Michael Jordan, Bruce Lee, Marcus Aurelius, Epiktetos, Louis Pasteur, Fuat Sezgin, Oktay Sinanoğlu vb.) ait gerçek, güvenilir bir söz ver.`,
        input: excludeAuthors?.length
          ? `Mümkünse son gösterilen şu isimler dışında birinden yeni bir söz seç: ${excludeAuthors.slice(-5).join(', ')}`
          : 'Yeni, etkileyici ve kısa bir motivasyon sözü ver.',
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              text: { type: 'string' },
              author: { type: 'string' },
            },
            required: ['text', 'author'],
          },
        },
      });

      return safeParseJson<{ text: string; author: string }>(
        interaction.output_text,
        { text: '', author: '' }
      );
    } catch (error) {
      throw normalizeGeminiError(error);
    }
  },

  async generateArsenalCards(
    category: string,
    categoryLabel: string,
    existingTitles: string[]
  ): Promise<{
    cards: Array<{
      title: string;
      meaning: string;
      example: string;
      tip?: string;
      synonyms?: string;
    }>;
  }> {
    if (!category || !categoryLabel) {
      throw new Error('Lütfen kart üretilecek kategoriyi seçin.');
    }
    try {
      const ai = getBrowserAiClient();
      const isEnglish = category === 'ingilizce';
      const isGerman = category === 'almanca';

      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        store: false,
        system_instruction: `${COACH_BASE_RULES}
Görevin: MEB ${isGerman ? '7. sınıf Almanca yazılı' : 'LGS 7. ve 8. sınıf'} düzeyinde, tamamen hatasız ve gerçek sınav değerine sahip 5 adet yeni "${categoryLabel}" mikro öğrenme kartı üretmek.
KURALLAR:
- Aşağıda listelenen mevcut kart başlıklarıyla KESİNLİKLE çakışma, birebir veya çok benzer olanları tekrar üretme.
- Her kart kısa, net, akılda kalıcı ve 100% TDK/MEB müfredatına doğru olmalı.
- Alan açıklamaları:
  * title: Kart başlığı (deyim/atasözü, TDK kural başlığı, İngilizce/Almanca kalıp, kavram ikilisi veya Mat/Fen tuzak başlığı).
  * meaning: Net anlamı, Doğru/Yanlış kıyaslaması, temel fark veya kural açıklaması.
  * example: Örnek cümle, diyalog veya kısa soru tuzağı uygulaması.
  * tip: Sık karıştırılan nokta veya hızlı hatırlama ipucu.
  ${isEnglish ? '* synonyms: LGS İngilizce eş anlamlıları (örn: "rely on = trust").' : isGerman ? '* synonyms: Varsa ilgili artikel/çoğul veya benzer kalıp (yoksa boş bırak).' : '* synonyms: Boş bırakabilirsin.'}`,
        input: `Kategori: ${categoryLabel} (${category})
Mevcut başlıklar (bunları tekrar etme):
${(existingTitles || []).join(', ')}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              cards: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    meaning: { type: 'string' },
                    example: { type: 'string' },
                    tip: { type: 'string' },
                    synonyms: { type: 'string' },
                  },
                  required: ['title', 'meaning', 'example', 'tip'],
                },
              },
            },
            required: ['cards'],
          },
        },
      });

      return safeParseJson(interaction.output_text, { cards: [] });
    } catch (error) {
      throw normalizeGeminiError(error);
    }
  },

  async suggestQuestionBankDistribution(payload: {
    days: Array<{
      date: string;
      gunAdi: string;
      isRestDay: boolean;
      currentMinutes: number;
      untimedTaskCount: number;
      currentLevel: string;
      targetCeilingMin: number;
      freeTimeMinutes?: number;
      remainingFreeMinutes?: number;
      utilizationPct?: number | null;
    }>;
    candidates: Array<{
      testId: string;
      ders: string;
      kitap: string;
      unite: string;
      test: string;
      soruSayisi: number;
      estMin: number;
      durum: 'unsolved' | 'review_needed';
      seviye: string;
    }>;
    preferences: {
      targetIntensity: 'rahat' | 'dengeli';
      restDayPolicy: 'skip' | 'max1_light';
      maxNewTestsPerDay: number;
      parentNote?: string;
    };
    context: {
      recentErrorCausesBySubject: Record<string, Record<string, number>>;
      upcomingExams14d: Array<{ ders: string; kalanGun: number }>;
      openWrongReviewsBySubject: Record<string, number>;
    };
  }): Promise<{
    summary: string;
    warnings: string[];
    assignments: Array<{ testId: string; date: string; reason: string }>;
  }> {
    if (!payload.candidates.length) {
      throw new Error('Dağıtılacak uygun aday test bulunamadı.');
    }
    try {
      const ai = getBrowserAiClient();
      const restRule =
        payload.preferences.restDayPolicy === 'skip'
          ? 'isRestDay: true (Mola / Hafif Gün) olan günlere yeni test koyma.'
          : 'isRestDay: true (Mola / Hafif Gün) olan günlere en fazla 1 hafif (kısa süreli) test koyabilirsin.';

      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        store: false,
        system_instruction: `${COACH_BASE_RULES}
Görevin: Verilen dar aday listesindeki soru bankası testlerini, verilen 7 günlük pencereye dengeli biçimde dağıtmak ve YALNIZCA geçerli JSON döndürmek.
KESİN KURALLAR:
1. YALNIZCA verilen "candidates" dizisindeki gerçek "testId" değerlerini kullan. Asla yeni veya uydurma testId üretme.
2. Aynı "testId" değerini asla birden fazla kez önerme.
3. YALNIZCA verilen 7 günlük "days" dizisindeki "date" (YYYY-MM-DD) tarihlerini kullan.
4. Her gün için "currentMinutes + yeni testlerin estMin toplamı" değerini mümkün olduğunca o günün "targetCeilingMin" sınırının ve "freeTimeMinutes" / "remainingFreeMinutes" kapasitesinin altında tut (serbest zamanı az veya doluluk oranı yüksek günlere ek yük yığma) ve "maxNewTestsPerDay" (${payload.preferences.maxNewTestsPerDay}) ek test sınırını aşma.
5. ${restRule}
6. "durum: review_needed" testlerine, yaklaşan 14 gün içi okul yazılılarına ("upcomingExams14d"), sık hata kök nedeni görülen derslere ve açık yanlış tekrarı olan derslere dengeli öncelik ver; aynı güne hep aynı dersi yığma.
7. Her öneri için en fazla 1 cümlelik kısa, somut Türkçe "reason" yaz. "summary" alanı 2–3 cümlelik kısa Türkçe özet olsun.`,
        input: JSON.stringify(payload),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              warnings: {
                type: 'array',
                items: { type: 'string' },
              },
              assignments: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    testId: { type: 'string' },
                    date: { type: 'string' },
                    reason: { type: 'string' },
                  },
                  required: ['testId', 'date', 'reason'],
                },
              },
            },
            required: ['summary', 'warnings', 'assignments'],
          },
        },
      });

      const rawText = (interaction.output_text || '').trim();
      if (!rawText) {
        throw new Error('PARSE_INVALID_JSON');
      }

      let parsed: unknown;
      try {
        const cleaned = rawText
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/```$/i, '')
          .trim();
        parsed = JSON.parse(cleaned);
      } catch {
        throw new Error('PARSE_INVALID_JSON');
      }

      if (!parsed || typeof parsed !== 'object') {
        throw new Error('PARSE_INVALID_JSON');
      }

      const obj = parsed as Record<string, unknown>;
      const summary = typeof obj.summary === 'string' ? obj.summary.trim() : '';
      const warnings = Array.isArray(obj.warnings)
        ? obj.warnings.filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
        : [];
      const assignments = Array.isArray(obj.assignments)
        ? obj.assignments
            .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
            .map((item) => ({
              testId: typeof item.testId === 'string' ? item.testId.trim() : '',
              date: typeof item.date === 'string' ? item.date.trim() : '',
              reason: typeof item.reason === 'string' ? item.reason.trim() : '',
            }))
        : [];

      return { summary, warnings, assignments };
    } catch (error) {
      if (error instanceof Error && error.message === 'PARSE_INVALID_JSON') {
        throw new Error(
          'Yapay zeka geçerli bir JSON dağıtım taslağı döndürmedi. Lütfen "Yeniden Öner" ile tekrar deneyin.'
        );
      }
      throw normalizeGeminiError(error);
    }
  },
};
