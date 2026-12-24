import type { ComponentType } from 'react';
import {
  BookOpen,
  BookOpenText,
  Calculator,
  Feather,
  FlaskConical,
  HeartHandshake,
  Landmark,
  Languages,
  MessageCircle,
} from 'lucide-react';
import { MockBranch, Subject } from '../types';

export type SubjectStyleKey = Subject | MockBranch | 'Okuma' | 'Genel';

export interface SubjectIdentity {
  key: string;
  accent: string;
  bg: string;
  border: string;
  text: string;
  stripe: string;
  icon: ComponentType<{ className?: string; style?: React.CSSProperties }>;
}

const IDENTITY_MAP: Record<string, SubjectIdentity> = {
  Matematik: {
    key: 'Matematik',
    accent: '#2563eb',
    bg: 'rgba(37, 99, 235, 0.13)',
    border: 'rgba(37, 99, 235, 0.30)',
    text: '#2563eb',
    stripe: '#3b82f6',
    icon: Calculator,
  },
  'Fen Bilimleri': {
    key: 'Fen Bilimleri',
    accent: '#059669',
    bg: 'rgba(5, 150, 105, 0.13)',
    border: 'rgba(5, 150, 105, 0.30)',
    text: '#059669',
    stripe: '#10b981',
    icon: FlaskConical,
  },
  Türkçe: {
    key: 'Türkçe',
    accent: '#e11d48',
    bg: 'rgba(225, 29, 72, 0.12)',
    border: 'rgba(225, 29, 72, 0.28)',
    text: '#e11d48',
    stripe: '#f43f5e',
    icon: BookOpenText,
  },
  'Sosyal Bilgiler / İnkılap': {
    key: 'Sosyal Bilgiler / İnkılap',
    accent: '#d97706',
    bg: 'rgba(217, 119, 6, 0.13)',
    border: 'rgba(217, 119, 6, 0.30)',
    text: '#d97706',
    stripe: '#f59e0b',
    icon: Landmark,
  },
  'İnkılap / Sosyal': {
    key: 'İnkılap / Sosyal',
    accent: '#d97706',
    bg: 'rgba(217, 119, 6, 0.13)',
    border: 'rgba(217, 119, 6, 0.30)',
    text: '#d97706',
    stripe: '#f59e0b',
    icon: Landmark,
  },
  İngilizce: {
    key: 'İngilizce',
    accent: '#7c3aed',
    bg: 'rgba(124, 58, 237, 0.13)',
    border: 'rgba(124, 58, 237, 0.30)',
    text: '#7c3aed',
    stripe: '#8b5cf6',
    icon: Languages,
  },
  'Din Kültürü': {
    key: 'Din Kültürü',
    accent: '#0d9488',
    bg: 'rgba(13, 148, 136, 0.13)',
    border: 'rgba(13, 148, 136, 0.30)',
    text: '#0d9488',
    stripe: '#14b8a6',
    icon: HeartHandshake,
  },
  Almanca: {
    key: 'Almanca',
    accent: '#0284c7',
    bg: 'rgba(2, 132, 199, 0.13)',
    border: 'rgba(2, 132, 199, 0.30)',
    text: '#0284c7',
    stripe: '#0ea5e9',
    icon: MessageCircle,
  },
  'Paragraf/Mantık': {
    key: 'Paragraf/Mantık',
    accent: '#db2777',
    bg: 'rgba(219, 39, 119, 0.12)',
    border: 'rgba(219, 39, 119, 0.28)',
    text: '#db2777',
    stripe: '#ec4899',
    icon: Feather,
  },
  Okuma: {
    key: 'Okuma',
    accent: '#475569',
    bg: 'rgba(71, 85, 105, 0.13)',
    border: 'rgba(71, 85, 105, 0.28)',
    text: '#475569',
    stripe: '#64748b',
    icon: BookOpen,
  },
  Genel: {
    key: 'Genel',
    accent: '#475569',
    bg: 'rgba(71, 85, 105, 0.13)',
    border: 'rgba(71, 85, 105, 0.28)',
    text: '#475569',
    stripe: '#64748b',
    icon: BookOpen,
  },
  Diğer: {
    key: 'Diğer',
    accent: '#475569',
    bg: 'rgba(71, 85, 105, 0.13)',
    border: 'rgba(71, 85, 105, 0.28)',
    text: '#475569',
    stripe: '#64748b',
    icon: BookOpen,
  },
};

export function getSubjectIdentity(subject: string): SubjectIdentity {
  return IDENTITY_MAP[subject] || IDENTITY_MAP.Diğer;
}
