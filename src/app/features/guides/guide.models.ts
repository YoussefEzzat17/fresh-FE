import { TicketStatus } from '../my-tickets/ticket.models';

/** Why a guide was recommended. ERROR_CODE matches come first. */
export type GuideMatchType = 'ERROR_CODE' | 'CATEGORY';

/** GET /api/guides/recommended?ticket= (also the diagnosis' suggestedGuide). */
export interface RecommendedGuideDto {
  guideId: number;
  title: string;
  /** The live version a run would start on. */
  liveVersion: number;
  matchedBy: GuideMatchType;
  /** e.g. "Matches error ERR_AUTH_503". */
  matchLabel: string;
}

/**
 * IN_PROGRESS: answering. OUTCOME_REACHED: finish it with …/complete.
 * COMPLETED: outcome applied to the ticket. ABANDONED: a new run started instead.
 */
export type GuideRunStatus = 'IN_PROGRESS' | 'OUTCOME_REACHED' | 'COMPLETED' | 'ABANDONED';

/** RESOLVED → Resolved. FOLLOW_UP → Waiting on customer (SLA pauses). ESCALATE → Escalated. */
export type OutcomeType = 'RESOLVED' | 'ESCALATE' | 'FOLLOW_UP';

export interface OptionDto {
  key: string;
  label: string;
}

/** The question to ask now. */
export interface CurrentStepDto {
  stepKey: string;
  question: string;
  options: OptionDto[];
  /** "Step 2 of N". N can drop as answers rule out longer paths. */
  stepNumber: number;
  maxSteps: number;
  /** What the customer's logs point to, when there is a hint for this error code. */
  hint: { answerKey: string; text: string } | null;
}

/** One answer already given. */
export interface AnsweredStepDto {
  /** 1-based. DELETE …/answers/{position} goes back to this step. */
  position: number;
  stepKey: string;
  question: string;
  answerKey: string;
  answerLabel: string;
}

export interface OutcomeDto {
  key: string;
  type: OutcomeType;
  /** What the agent found. */
  result: string;
  /** What to say to the customer. */
  customerScript: string;
}

export interface GuideRunDto {
  id: number;
  guideId: number;
  guideTitle: string;
  version: number;
  ticketNumber: string;
  status: GuideRunStatus;
  /** Null once an outcome is reached or the run has ended. */
  currentStep: CurrentStepDto | null;
  path: AnsweredStepDto[];
  outcome: OutcomeDto | null;
  startedAt: string;
  startedBy: string;
  completedAt: string | null;
}

/** POST /api/guide-runs/{id}/complete */
export interface CompletedRunDto {
  run: GuideRunDto;
  outcomeType: OutcomeType;
  /** The ticket's status after the outcome. */
  ticketStatus: TicketStatus;
  /** Logged to Customer contact as "Told customer: …". */
  customerScript: string;
}
