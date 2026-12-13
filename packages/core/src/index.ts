export { DomainError } from './shared/domain-error.js';

// orchestration
export { Difficulty, type DifficultyGrade, type DifficultySignals } from './orchestration/domain/difficulty.js';
export { MODEL_ID, type Assignment, type ModelTier, type TeamRole } from './orchestration/domain/team.js';
export { ModelNames } from './orchestration/domain/model-names.js';
export { greetingReply } from './orchestration/domain/question-hint.js';
export { ModelRoutingTeam } from './orchestration/application/model-routing-team.js';
export { ModelSettingsDto } from './orchestration/application/dto/model-settings.dto.js';
export { TestRun, type FailureKind } from './orchestration/domain/test-run.js';
export { WritePolicy } from './orchestration/domain/write-policy.js';
export { ToolRisk, type ToolDecision, type ToolVerdict } from './orchestration/domain/tool-risk.js';
export {
  Verification,
  VerificationVerdict,
  type CheckName,
  type CheckResult,
  type CheckStatus,
  type CheckVerdict,
} from './orchestration/domain/verification.js';
export { RunScope, type ScopeDecision, type StopReason } from './orchestration/domain/run-scope.js';
export { WorkspaceState } from './orchestration/domain/workspace-state.js';
export { relativeToRoot, isInsideRoot, toPosixPath } from './shared/path-pattern.js';
export { oneAtATime } from './shared/one-at-a-time.js';
export {
  WorkOrder,
  type HaltReason,
  type ImplementerRung,
  type ReviewVerdict,
  type ScenarioSummary,
  type Stage,
  type SupportRequest,
} from './orchestration/domain/work-order.js';
export type { WorkOrderRepository } from './orchestration/domain/work-order.repository.js';
export { OpenWorkOrderDto } from './orchestration/application/dto/open-work-order.dto.js';
export { WorkReportDto, REPORT_TOKEN_BUDGET, type ReportResult } from './orchestration/application/dto/work-report.dto.js';
export { WorkOrderStatusDto } from './orchestration/application/dto/work-order-status.dto.js';
export { WorkOrderService } from './orchestration/application/work-order.service.js';
export { MinimalLoopService, type MinimalLoopDeps, type RunOutcome } from './orchestration/application/minimal-loop.service.js';
export {
  IntakeDto,
  type AcceptanceCriterion,
  type AcceptanceKind,
  type Assumption,
  type SettledAssumptionChoice,
} from './orchestration/application/dto/intake.dto.js';
export {
  ExplanationDto,
  MemberReportDto,
  EXPLANATION_TOKEN_BUDGET,
  type Decision,
  type ReadingStop,
} from './orchestration/application/dto/explanation.dto.js';
export { VitestReportDto } from './orchestration/application/dto/vitest-report.dto.js';
export { LearningBook, type PatternNote } from './orchestration/domain/learning-book.js';
export { FileLearningStore } from './orchestration/infrastructure/file-learning-store.js';
export { CompanyBook, type CompanyEntry } from './orchestration/domain/company-book.js';
export { FileCompanyBook } from './orchestration/infrastructure/file-company-book.js';
export { Routine, RoutineBook, type Cadence } from './orchestration/domain/routine.js';
export { Standup, type StandupRepo } from './orchestration/domain/standup.js';
export { TodoAsk, type TodoCard, type TodoItem } from './orchestration/domain/todo-ask.js';
export { RepoDigest, type DigestRepo } from './orchestration/domain/repo-digest.js';
export type { WorkspaceFacts } from './orchestration/application/workspace-facts.js';
export { WorkspaceText, type RepoState, type SearchHit, type CommitLine, type CiRun, type CiJobLog, type Manifest, type SheetData } from './orchestration/domain/workspace-text.js';
export { FileRoutineStore } from './orchestration/infrastructure/file-routine-store.js';
export { SessionBudget, type BudgetLevel, type BudgetWindow } from './orchestration/domain/session-budget.js';
export { MEMBER_ROLES, ROLE_INFO, type RoleInfo } from './orchestration/domain/member-role.js';
export { Department, DEPARTMENT_ORDER, LAUNCH_ORDER, type DepartmentId, type DepartmentMember, type DepartmentMemberRole } from './orchestration/domain/department.js';
export { ReadingGuideDto, type ReadingGuideProps, type RunStopReason, type SettledAssumption } from './orchestration/application/dto/reading-guide.dto.js';
export {
  RoleSettingsDto,
  ROLE_TOOLS,
  REQUIRED_ROLES,
  type RoleOverride,
  type RoleOverrides,
  type Effort,
  type MemberRole,
  type RoleSetting,
} from './orchestration/application/dto/role-settings.dto.js';
export { RoleOverridesDto } from './orchestration/application/dto/role-overrides.dto.js';
export { PlanUsageDto, type PlanUsage, type UsageWindow } from './orchestration/application/dto/plan-usage.dto.js';
export { INTAKE_SCHEMA, TESTER_REPORT_SCHEMA, IMPLEMENTER_REPORT_SCHEMA } from './orchestration/application/dto/schemas.js';
export type * from './orchestration/application/ports.js';
export { InMemoryWorkOrderRepository } from './orchestration/infrastructure/in-memory-work-order.repository.js';

// profile
export { Profile, type SyncTarget } from './profile/domain/profile.js';
export { MatchRule, type WorkspaceContext } from './profile/domain/match-rule.js';
export { ProfileBook, type ProfileRequest, type Resolution, type ResolutionSource } from './profile/domain/profile-book.js';
export { ProfileConfigDto } from './profile/application/dto/profile-config.dto.js';

// infrastructure (CLI가 조립한다)
export { AgentSdkTeamMember, withTeamInstruction, type AgentSdkTeamMemberOptions } from './orchestration/infrastructure/agent-sdk-team-member.js';
export { PromptLibrary } from './orchestration/infrastructure/prompt-library.js';
export { DbProbeSql, DbTableName, DbToolAccess, DB_SAMPLE_MAX_ROWS, type DbDialect } from './orchestration/domain/db-tools.js';
export type { DbToolReply, LinkedDatabase } from './orchestration/application/linked-database.js';
export { Connector, ConnectorBook, ConnectorPreset, ConnectorTool, ConnectorWriteIntent, type ConnectorAccess, type ConnectorFields, type ConnectorOAuth } from './orchestration/domain/connector.js';
export { MarketplaceName, MarketplaceSource, PluginId, PluginPick, PluginReach, SkillName } from './orchestration/domain/plugin.js';
export type { PluginLoad } from './orchestration/infrastructure/agent-sdk-team-member.js';
export { ConnectorBookDto, type ConnectorBookFile } from './orchestration/application/dto/connector-book.dto.js';
export { connectorServers, type ConnectorServers } from './orchestration/infrastructure/connector-servers.js';
export { GitWorkspace } from './orchestration/infrastructure/git-workspace.js';
export { readPlanUsage } from './orchestration/infrastructure/agent-sdk-plan-usage.js';
export { NodeChecks, NodeProject, type PackageManager } from './orchestration/infrastructure/node-checks.js';
export { projectEnv } from './orchestration/infrastructure/project-env.js';
export { projectChecks, ToolchainChecks, XcodeChecks } from './orchestration/infrastructure/toolchain-checks.js';
export { Toolchain } from './orchestration/domain/toolchain.js';
export { FileRunLog } from './orchestration/infrastructure/file-run-log.js';
export { SecretPolicy } from './orchestration/domain/secret-policy.js';
export { RauhaIgnoreDto } from './orchestration/application/dto/rauha-ignore.dto.js';
export { listSecretFiles, loadSecretPolicy } from './orchestration/infrastructure/load-secret-policy.js';
export { ChatSnapshotDto, type ChatSnapshot } from './orchestration/application/dto/chat-snapshot.dto.js';
export { FileChatSnapshots } from './orchestration/infrastructure/file-chat-snapshots.js';
export { KnowledgeService } from './knowledge/application/knowledge.service.js';
export type { KnowledgePort } from './knowledge/application/ports.js';
export { GitRepoReader } from './knowledge/infrastructure/git-repo-reader.js';
export { FileKnowledgeStore } from './knowledge/infrastructure/file-knowledge-store.js';
export { RepoRef } from './knowledge/domain/repo-ref.js';
export { Workspace, type RepoPick, type WorkspaceRepo } from './workspace/domain/workspace.js';
export { discoverRepos, isRepo } from './workspace/infrastructure/discover-repos.js';
export { FileWorkspaceStore, type SavedWorkspace } from './workspace/infrastructure/file-workspace-store.js';
export { WorkspaceSession, type RepoSession } from './workspace/application/workspace-session.js';
export { FileWorkLock, projectLockFile } from './orchestration/infrastructure/file-work-lock.js';
export {
  createToolGuard,
  type PermissionAnswer,
  type PermissionAsker,
  type PermissionRequest,
  type ToolGuardOptions,
} from './orchestration/infrastructure/tool-guard.js';
export { loadProfileConfig } from './profile/infrastructure/config-file.js';

// memory
export {
  recallBlock,
  WorkMemory,
  type MemoryEdge,
  type MemoryEdgeKind,
  type MemoryEntry,
  type MemoryNode,
  type MemoryNodeKind,
  type Recall,
} from './memory/domain/work-memory.js';
export type { MemoryPort } from './memory/application/memory.port.js';
export { projectMemoryFile, SqliteMemory } from './memory/infrastructure/sqlite-memory.js';
export { StyleGraph, StyleSignal, mergeClaudeMd, mergeLanguageSetting, STYLE_BEGIN, STYLE_END, type StyleNode, type StylePreference, type StyleTopic } from './memory/domain/style-graph.js';
export { extractStyle } from './memory/infrastructure/agent-sdk-style-extract.js';
export { ChatSession, workMemoryFrom, type AlsoRepo, type ChatSessionDeps, type TurnOutcome, type WorkspaceKnown } from './orchestration/application/chat-session.js';
export type { RunContextBlocks } from './orchestration/application/minimal-loop.service.js';
export { DesignService, type DesignPort, type DesignInput, type DesignResult } from './design/application/design.service.js';
export type { DesignApproval, DesignPlan, DesignQuestion } from './design/application/ports.js';
export { FileDesignStore } from './design/infrastructure/file-design-store.js';
export type { DesignTaskResult } from './orchestration/application/chat-session.js';
export type { DesignUserPort, DesignStorePort } from './design/application/ports.js';
export { InfraRiskDto, type InfraRisk, type CostDirection, type Downtime } from './orchestration/application/dto/infra-risk.dto.js';
export { Rule, RuleBook, type RuleBucket, type RuleScope, type RuleMatch, type RuleVerdict } from './orchestration/domain/rule-book.js';
export { RuleBookDto } from './orchestration/application/dto/rule-book.dto.js';
export { DefaultRuleSet, DEFAULT_RULES, type DefaultVariant, type DefaultEdit } from './orchestration/domain/default-rules.js';
export { DefaultRulesDto, type DefaultRuleView, type DefaultRulesJson } from './orchestration/application/dto/default-rules.dto.js';
export { FileRuleStore } from './orchestration/infrastructure/file-rule-store.js';
export { RuleDraftDto, RULE_DRAFT_SCHEMA, type RuleDraft } from './orchestration/application/dto/rule-draft.dto.js';
export { draftRule } from './orchestration/infrastructure/agent-sdk-rule-parser.js';
export { CommitDraftDto, commitDraftPrompt, COMMIT_DIFF_LIMIT, type CommitDraft } from './orchestration/application/dto/commit-draft.dto.js';
export { draftCommit } from './orchestration/infrastructure/agent-sdk-commit-draft.js';
export { MeetingSummaryDto, meetingSummaryPrompt, MEETING_TRANSCRIPT_LIMIT, type MeetingSummary } from './orchestration/application/dto/meeting-summary.dto.js';
export { summarizeMeeting } from './orchestration/infrastructure/agent-sdk-meeting-summary.js';
export { draftResume, RESUME_NOTE_LIMIT } from './orchestration/infrastructure/agent-sdk-resume-draft.js';
export { COMPANIES, STAGES, STAMPS, CompanyVerdictDto, companyOf, HOLD_BAND, YEARS_GAP_MAX, type Company, type CompanyVerdict, type Recruiter, type Principle, type Stamp, type StageId } from './orchestration/application/dto/interview.dto.js';
export { askInterviewer, evaluateCompany, researchMarket } from './orchestration/infrastructure/agent-sdk-interview.js';
export { CRITERIA, draftPostings, INDUSTRY_ROLES, JOB_ROLES, LANGUAGE_POLICY_LABEL, seniorityOf, type JobPosting, type Rubric, type CriterionKey, type LanguagePolicy, type Market, type MarketProfile, type PostingBasis, type PostingInput, type RoleKey } from './orchestration/domain/job-posting.js';
export { MarketDto } from './orchestration/application/dto/market.dto.js';
export { draftBlog, BLOG_NOTE_LIMIT, type BlogTone, type BlogQuery } from './orchestration/infrastructure/agent-sdk-blog-draft.js';

// analysis
export { AnalysisService, ASK_WAIT_MS, type AnalysisServiceDeps } from './analysis/application/analysis.service.js';
export type { AnalysisDocsPort, AnalysisInput, AnalysisPort, AnalysisResult, AnalysisUserPort, ApprovalCard, ApprovalReply, AskTimer, DirectionCard, DirectionReply } from './analysis/application/ports.js';
export type { DirectionAnswer, DirectionOption } from './analysis/domain/direction.js';
export { FileAnalysisDocs, realAskTimer } from './analysis/infrastructure/file-analysis-docs.js';
export type { AnalysisChoice } from './orchestration/application/turn-outcome.js';
export { DirectionChoice, DirectionSet } from './analysis/domain/direction.js';
