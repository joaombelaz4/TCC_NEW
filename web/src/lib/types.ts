export interface User {
  id: number;
  name: string;
  email: string;
}

export interface Pool {
  id: number;
  name: string;
  size: string | null;
  pH: number | null;
  lastReadingAt: string | null;
  readings: number;
}

export interface Reading {
  recordedAt: string;
  ph: number;
  status: 'ok' | 'warn' | 'danger';
}

export interface Alert {
  id: number;
  pool: string;
  type: 'ok' | 'warn' | 'danger';
  title: string;
  msg: string;
  occurredAt: string;
}

export interface Settings {
  ph_min?: string;
  ph_max?: string;
  [key: string]: string | undefined;
}

export type LabIntervalUnit = 'seconds' | 'minutes' | 'hours' | 'days';
export type LabClassification = 'strong_acid' | 'acid' | 'neutral' | 'base' | 'strong_base';

export interface LabRun {
  id: number;
  analysisId: number;
  analysisName: string;
  sampleIdentifier: string;
  ph: number | null;
  classification: LabClassification | null;
  classificationLabel: string | null;
  color: string | null;
  measuredAt: string | null;
  requestedAt: string;
  processedAt: string | null;
  source: 'automatic' | 'manual';
  status: 'pending' | 'completed' | 'failed';
  errorMessage: string | null;
}

export interface LabAnalysis {
  id: number;
  name: string;
  sampleIdentifier: string;
  intervalValue: number;
  intervalUnit: LabIntervalUnit;
  autoEnabled: boolean;
  status: 'active' | 'paused';
  createdAt: string;
  nextRunAt: string | null;
  lastRunAt: string | null;
  latestRun: Pick<LabRun, 'id' | 'ph' | 'classification' | 'classificationLabel' | 'color' | 'measuredAt' | 'source' | 'status'> | null;
}

export interface LabClassificationInfo {
  key: LabClassification;
  label: string;
  color: string;
}

export interface LabAnalysesResponse {
  analyses: LabAnalysis[];
  deviceBusy: boolean;
  classifications: LabClassificationInfo[];
}
