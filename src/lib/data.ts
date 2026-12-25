// src/lib/data.ts
export type Domain = 'literacy' | 'numeracy' | 'cognitive' | 'communication' | 'social';

export interface Student {
  id: string;
  name: string;
  avatarUrl: string;
  totalStars: number;
}

export interface ActivityResult {
  recordId: string;
  studentId: string;
  activityId: string;
  attempts: number;
  accuracy: number;
  completionTimeSec: number;
  starsEarned: number;
  syncStatus: 'PENDING' | 'SYNCED';
  createdAt: string;
}
