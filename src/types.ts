// Worker environment bindings
export interface Env {
  DB: D1Database;
  API_SECRET_KEY: string;
  AI_PROVIDER?: string;
  GEMINI_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
  OPENAI_API_KEY?: string;
}

// Database models
export interface Exam {
  id: string;
  title: string;
  external_exam_id: string | null;
  created_at: string;
}

export interface McQuestion {
  id: string;
  exam_id: string;
  question_number: number;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_answer: 'A' | 'B' | 'C' | 'D';
}

export interface OpenQuestion {
  id: string;
  exam_id: string;
  question_number: number;
  question_text: string;
  model_answer: string;
  max_score: number;
}

// AI provider context
export interface ExamContext {
  mc_question_count: number;
  open_question_count: number;
  mc_questions: { question_number: number; question_text: string }[];
  open_questions: { question_number: number; question_text: string }[];
}

// API request/response types
export interface CreateExamRequest {
  title: string;
  external_exam_id?: string;
  mc_questions: {
    question_number: number;
    question_text: string;
    option_a: string;
    option_b: string;
    option_c: string;
    option_d: string;
    correct_answer: 'A' | 'B' | 'C' | 'D';
  }[];
  open_questions: {
    question_number: number;
    question_text: string;
    model_answer: string;
    max_score?: number;
  }[];
}

export interface CreateExamResponse {
  id: string;
  title: string;
  external_exam_id: string | null;
  mc_questions: McQuestion[];
  open_questions: OpenQuestion[];
  created_at: string;
}

export interface ExtractedAnswers {
  mc_answers: { question_number: number; answer: string }[];
  open_answers: { question_number: number; answer: string }[];
}

export interface SubmissionUploadResponse {
  submission_id: string;
  exam_id: string;
  student_name: string | null;
  external_student_id: string | null;
  external_exam_id: string | null;
  status: string;
  extracted_answers: ExtractedAnswers;
}

export interface BatchUploadResponse {
  batch_id: string;
  total: number;
  processed: number;
  failed: number;
  submissions: SubmissionUploadResponse[];
}

export interface ConfirmAnswersRequest {
  mc_answers: { question_number: number; answer: string }[];
  open_answers: { question_number: number; answer: string }[];
}

export interface ManualScoresRequest {
  scores: {
    question_number: number;
    score: number;
    feedback?: string;
  }[];
}

export interface GradeResponse {
  submission_id: string;
  status: string;
  mc_score: number;
  mc_total: number;
  open_score: number | null;
  open_total: number;
  total_score: number | null;
}

export interface SubmissionResults {
  submission_id: string;
  exam_id: string;
  student_name: string | null;
  external_student_id: string | null;
  external_exam_id: string | null;
  status: string;
  mc_score: number | null;
  mc_total: number | null;
  open_score: number | null;
  open_total: number | null;
  total_score: number | null;
  mc_answers: {
    question_number: number;
    student_answer: string | null;
    correct_answer: string | null;
    is_correct: boolean | null;
  }[];
  open_answers: {
    question_number: number;
    extracted_answer: string | null;
    ai_score: number | null;
    ai_feedback: string | null;
  }[];
}

export interface ExamReport {
  exam_id: string;
  title: string;
  external_exam_id: string | null;
  total_submissions: number;
  graded_submissions: number;
  average_mc_score: number | null;
  average_open_score: number | null;
  average_total_score: number | null;
  submissions: SubmissionResults[];
}

export interface ErrorResponse {
  error: string;
  details?: unknown;
}

export interface ApiConfig {
  ai_enabled: boolean;
  ai_provider: string | null;
  ocr_enabled: boolean;
  ai_grading_enabled: boolean;
}
