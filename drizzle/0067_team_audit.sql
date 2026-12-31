CREATE TABLE `auditContext` (
	`id` integer PRIMARY KEY NOT NULL,
	`actor` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `auditEvents` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`at` integer NOT NULL,
	`actor` text NOT NULL,
	`entity` text NOT NULL,
	`recordId` text NOT NULL,
	`action` text NOT NULL,
	`fields` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `audit_record_history` ON `auditEvents` (`recordId`,`id`);
--> statement-breakpoint
CREATE TRIGGER auditEvents_no_update BEFORE UPDATE ON auditEvents
BEGIN
  SELECT RAISE(ABORT, 'Audit events are append-only');
END;
--> statement-breakpoint
CREATE TRIGGER auditEvents_no_delete BEFORE DELETE ON auditEvents
BEGIN
  SELECT RAISE(ABORT, 'Audit events are append-only');
END;
--> statement-breakpoint
CREATE TRIGGER audit_account_create AFTER INSERT ON [account]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), NEW.userId),
    'account', NEW.[id], 'create', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_account_update AFTER UPDATE ON [account]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), NEW.userId),
    'account', NEW.[id], 'update', rtrim(
    CASE WHEN OLD.[id] IS NOT NEW.[id] THEN 'id,' ELSE '' END ||
    CASE WHEN OLD.[userId] IS NOT NEW.[userId] THEN 'userId,' ELSE '' END ||
    CASE WHEN OLD.[accountId] IS NOT NEW.[accountId] THEN 'accountId,' ELSE '' END ||
    CASE WHEN OLD.[providerId] IS NOT NEW.[providerId] THEN 'providerId,' ELSE '' END ||
    CASE WHEN OLD.[scope] IS NOT NEW.[scope] THEN 'scope,' ELSE '' END ||
    CASE WHEN OLD.[password] IS NOT NEW.[password] THEN 'password,' ELSE '' END ||
    CASE WHEN OLD.[createdAt] IS NOT NEW.[createdAt] THEN 'createdAt,' ELSE '' END, ','));
END;
--> statement-breakpoint
CREATE TRIGGER audit_account_delete AFTER DELETE ON [account]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), OLD.userId),
    'account', OLD.[id], 'delete', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_apiTokens_create AFTER INSERT ON [apiTokens]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), NEW.userId),
    'apiTokens', NEW.[id], 'create', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_apiTokens_delete AFTER DELETE ON [apiTokens]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), OLD.userId),
    'apiTokens', OLD.[id], 'delete', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_gateReviews_create AFTER INSERT ON [gateReviews]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'gateReviews', NEW.[id], 'create', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_gateReviews_update AFTER UPDATE ON [gateReviews]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'gateReviews', NEW.[id], 'update', rtrim(
    CASE WHEN OLD.[id] IS NOT NEW.[id] THEN 'id,' ELSE '' END ||
    CASE WHEN OLD.[projectId] IS NOT NEW.[projectId] THEN 'projectId,' ELSE '' END ||
    CASE WHEN OLD.[gateNumber] IS NOT NEW.[gateNumber] THEN 'gateNumber,' ELSE '' END ||
    CASE WHEN OLD.[decision] IS NOT NEW.[decision] THEN 'decision,' ELSE '' END ||
    CASE WHEN OLD.[rationale] IS NOT NEW.[rationale] THEN 'rationale,' ELSE '' END ||
    CASE WHEN OLD.[reviewDate] IS NOT NEW.[reviewDate] THEN 'reviewDate,' ELSE '' END ||
    CASE WHEN OLD.[attendees] IS NOT NEW.[attendees] THEN 'attendees,' ELSE '' END ||
    CASE WHEN OLD.[deliverables] IS NOT NEW.[deliverables] THEN 'deliverables,' ELSE '' END ||
    CASE WHEN OLD.[conditions] IS NOT NEW.[conditions] THEN 'conditions,' ELSE '' END ||
    CASE WHEN OLD.[supplyCheck] IS NOT NEW.[supplyCheck] THEN 'supplyCheck,' ELSE '' END ||
    CASE WHEN OLD.[ecoCheck] IS NOT NEW.[ecoCheck] THEN 'ecoCheck,' ELSE '' END ||
    CASE WHEN OLD.[minutesSummary] IS NOT NEW.[minutesSummary] THEN 'minutesSummary,' ELSE '' END ||
    CASE WHEN OLD.[mustMeet] IS NOT NEW.[mustMeet] THEN 'mustMeet,' ELSE '' END ||
    CASE WHEN OLD.[shouldMeet] IS NOT NEW.[shouldMeet] THEN 'shouldMeet,' ELSE '' END ||
    CASE WHEN OLD.[resourcesCommitted] IS NOT NEW.[resourcesCommitted] THEN 'resourcesCommitted,' ELSE '' END ||
    CASE WHEN OLD.[committedFtes] IS NOT NEW.[committedFtes] THEN 'committedFtes,' ELSE '' END ||
    CASE WHEN OLD.[committedBudget] IS NOT NEW.[committedBudget] THEN 'committedBudget,' ELSE '' END ||
    CASE WHEN OLD.[decidedBy] IS NOT NEW.[decidedBy] THEN 'decidedBy,' ELSE '' END ||
    CASE WHEN OLD.[recordedBy] IS NOT NEW.[recordedBy] THEN 'recordedBy,' ELSE '' END ||
    CASE WHEN OLD.[prismEvaluationId] IS NOT NEW.[prismEvaluationId] THEN 'prismEvaluationId,' ELSE '' END ||
    CASE WHEN OLD.[beforeState] IS NOT NEW.[beforeState] THEN 'beforeState,' ELSE '' END ||
    CASE WHEN OLD.[afterState] IS NOT NEW.[afterState] THEN 'afterState,' ELSE '' END ||
    CASE WHEN OLD.[nextGateDate] IS NOT NEW.[nextGateDate] THEN 'nextGateDate,' ELSE '' END ||
    CASE WHEN OLD.[snapshot] IS NOT NEW.[snapshot] THEN 'snapshot,' ELSE '' END ||
    CASE WHEN OLD.[createdAt] IS NOT NEW.[createdAt] THEN 'createdAt,' ELSE '' END, ','));
END;
--> statement-breakpoint
CREATE TRIGGER audit_gateReviews_delete AFTER DELETE ON [gateReviews]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'gateReviews', OLD.[id], 'delete', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_ideas_create AFTER INSERT ON [ideas]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'ideas', NEW.[id], 'create', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_ideas_update AFTER UPDATE ON [ideas]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'ideas', NEW.[id], 'update', rtrim(
    CASE WHEN OLD.[id] IS NOT NEW.[id] THEN 'id,' ELSE '' END ||
    CASE WHEN OLD.[title] IS NOT NEW.[title] THEN 'title,' ELSE '' END ||
    CASE WHEN OLD.[description] IS NOT NEW.[description] THEN 'description,' ELSE '' END ||
    CASE WHEN OLD.[status] IS NOT NEW.[status] THEN 'status,' ELSE '' END ||
    CASE WHEN OLD.[submittedBy] IS NOT NEW.[submittedBy] THEN 'submittedBy,' ELSE '' END ||
    CASE WHEN OLD.[agent] IS NOT NEW.[agent] THEN 'agent,' ELSE '' END ||
    CASE WHEN OLD.[submittedAt] IS NOT NEW.[submittedAt] THEN 'submittedAt,' ELSE '' END ||
    CASE WHEN OLD.[promotedToProjectId] IS NOT NEW.[promotedToProjectId] THEN 'promotedToProjectId,' ELSE '' END ||
    CASE WHEN OLD.[tags] IS NOT NEW.[tags] THEN 'tags,' ELSE '' END ||
    CASE WHEN OLD.[score] IS NOT NEW.[score] THEN 'score,' ELSE '' END ||
    CASE WHEN OLD.[declineReason] IS NOT NEW.[declineReason] THEN 'declineReason,' ELSE '' END ||
    CASE WHEN OLD.[prismEvaluationId] IS NOT NEW.[prismEvaluationId] THEN 'prismEvaluationId,' ELSE '' END ||
    CASE WHEN OLD.[reviewNotes] IS NOT NEW.[reviewNotes] THEN 'reviewNotes,' ELSE '' END ||
    CASE WHEN OLD.[promotion] IS NOT NEW.[promotion] THEN 'promotion,' ELSE '' END ||
    CASE WHEN OLD.[reviewedAt] IS NOT NEW.[reviewedAt] THEN 'reviewedAt,' ELSE '' END ||
    CASE WHEN OLD.[reviewedBy] IS NOT NEW.[reviewedBy] THEN 'reviewedBy,' ELSE '' END ||
    CASE WHEN OLD.[createdAt] IS NOT NEW.[createdAt] THEN 'createdAt,' ELSE '' END, ','));
END;
--> statement-breakpoint
CREATE TRIGGER audit_ideas_delete AFTER DELETE ON [ideas]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'ideas', OLD.[id], 'delete', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_inviteTokens_create AFTER INSERT ON [inviteTokens]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'inviteTokens', NEW.[id], 'create', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_inviteTokens_update AFTER UPDATE ON [inviteTokens]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'inviteTokens', NEW.[id], 'update', rtrim(
    CASE WHEN OLD.[id] IS NOT NEW.[id] THEN 'id,' ELSE '' END ||
    CASE WHEN OLD.[token] IS NOT NEW.[token] THEN 'token,' ELSE '' END ||
    CASE WHEN OLD.[role] IS NOT NEW.[role] THEN 'role,' ELSE '' END ||
    CASE WHEN OLD.[createdBy] IS NOT NEW.[createdBy] THEN 'createdBy,' ELSE '' END ||
    CASE WHEN OLD.[usedBy] IS NOT NEW.[usedBy] THEN 'usedBy,' ELSE '' END ||
    CASE WHEN OLD.[expiresAt] IS NOT NEW.[expiresAt] THEN 'expiresAt,' ELSE '' END ||
    CASE WHEN OLD.[usedAt] IS NOT NEW.[usedAt] THEN 'usedAt,' ELSE '' END ||
    CASE WHEN OLD.[revokedAt] IS NOT NEW.[revokedAt] THEN 'revokedAt,' ELSE '' END ||
    CASE WHEN OLD.[createdAt] IS NOT NEW.[createdAt] THEN 'createdAt,' ELSE '' END, ','));
END;
--> statement-breakpoint
CREATE TRIGGER audit_inviteTokens_delete AFTER DELETE ON [inviteTokens]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'inviteTokens', OLD.[id], 'delete', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_keyResults_create AFTER INSERT ON [keyResults]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'keyResults', NEW.[objectiveId] || '/' || NEW.[id], 'create', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_keyResults_update AFTER UPDATE ON [keyResults]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'keyResults', NEW.[objectiveId] || '/' || NEW.[id], 'update', rtrim(
    CASE WHEN OLD.[id] IS NOT NEW.[id] THEN 'id,' ELSE '' END ||
    CASE WHEN OLD.[objectiveId] IS NOT NEW.[objectiveId] THEN 'objectiveId,' ELSE '' END ||
    CASE WHEN OLD.[title] IS NOT NEW.[title] THEN 'title,' ELSE '' END ||
    CASE WHEN OLD.[unit] IS NOT NEW.[unit] THEN 'unit,' ELSE '' END ||
    CASE WHEN OLD.[baseline] IS NOT NEW.[baseline] THEN 'baseline,' ELSE '' END ||
    CASE WHEN OLD.[target] IS NOT NEW.[target] THEN 'target,' ELSE '' END ||
    CASE WHEN OLD.[current] IS NOT NEW.[current] THEN 'current,' ELSE '' END ||
    CASE WHEN OLD.[dueDate] IS NOT NEW.[dueDate] THEN 'dueDate,' ELSE '' END ||
    CASE WHEN OLD.[sortOrder] IS NOT NEW.[sortOrder] THEN 'sortOrder,' ELSE '' END, ','));
END;
--> statement-breakpoint
CREATE TRIGGER audit_keyResults_delete AFTER DELETE ON [keyResults]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'keyResults', OLD.[objectiveId] || '/' || OLD.[id], 'delete', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_objectives_create AFTER INSERT ON [objectives]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'objectives', NEW.[id], 'create', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_objectives_update AFTER UPDATE ON [objectives]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'objectives', NEW.[id], 'update', rtrim(
    CASE WHEN OLD.[id] IS NOT NEW.[id] THEN 'id,' ELSE '' END ||
    CASE WHEN OLD.[portfolioId] IS NOT NEW.[portfolioId] THEN 'portfolioId,' ELSE '' END ||
    CASE WHEN OLD.[title] IS NOT NEW.[title] THEN 'title,' ELSE '' END ||
    CASE WHEN OLD.[owner] IS NOT NEW.[owner] THEN 'owner,' ELSE '' END ||
    CASE WHEN OLD.[period] IS NOT NEW.[period] THEN 'period,' ELSE '' END ||
    CASE WHEN OLD.[sortOrder] IS NOT NEW.[sortOrder] THEN 'sortOrder,' ELSE '' END ||
    CASE WHEN OLD.[createdAt] IS NOT NEW.[createdAt] THEN 'createdAt,' ELSE '' END, ','));
END;
--> statement-breakpoint
CREATE TRIGGER audit_objectives_delete AFTER DELETE ON [objectives]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'objectives', OLD.[id], 'delete', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_passkey_create AFTER INSERT ON [passkey]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), NEW.userId),
    'passkey', NEW.[id], 'create', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_passkey_delete AFTER DELETE ON [passkey]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), OLD.userId),
    'passkey', OLD.[id], 'delete', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_portfolioSnapshots_create AFTER INSERT ON [portfolioSnapshots]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'portfolioSnapshots', NEW.[id], 'create', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_portfolioSnapshots_update AFTER UPDATE ON [portfolioSnapshots]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'portfolioSnapshots', NEW.[id], 'update', rtrim(
    CASE WHEN OLD.[id] IS NOT NEW.[id] THEN 'id,' ELSE '' END ||
    CASE WHEN OLD.[portfolioId] IS NOT NEW.[portfolioId] THEN 'portfolioId,' ELSE '' END ||
    CASE WHEN OLD.[summary] IS NOT NEW.[summary] THEN 'summary,' ELSE '' END ||
    CASE WHEN OLD.[capture] IS NOT NEW.[capture] THEN 'capture,' ELSE '' END, ','));
END;
--> statement-breakpoint
CREATE TRIGGER audit_portfolioSnapshots_delete AFTER DELETE ON [portfolioSnapshots]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'portfolioSnapshots', OLD.[id], 'delete', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_portfolios_create AFTER INSERT ON [portfolios]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'portfolios', NEW.[id], 'create', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_portfolios_update AFTER UPDATE ON [portfolios]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'portfolios', NEW.[id], 'update', rtrim(
    CASE WHEN OLD.[id] IS NOT NEW.[id] THEN 'id,' ELSE '' END ||
    CASE WHEN OLD.[name] IS NOT NEW.[name] THEN 'name,' ELSE '' END ||
    CASE WHEN OLD.[description] IS NOT NEW.[description] THEN 'description,' ELSE '' END ||
    CASE WHEN OLD.[snapshots] IS NOT NEW.[snapshots] THEN 'snapshots,' ELSE '' END ||
    CASE WHEN OLD.[settings] IS NOT NEW.[settings] THEN 'settings,' ELSE '' END ||
    CASE WHEN OLD.[createdAt] IS NOT NEW.[createdAt] THEN 'createdAt,' ELSE '' END, ','));
END;
--> statement-breakpoint
CREATE TRIGGER audit_portfolios_delete AFTER DELETE ON [portfolios]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'portfolios', OLD.[id], 'delete', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_postLaunchReviews_create AFTER INSERT ON [postLaunchReviews]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'postLaunchReviews', NEW.[id], 'create', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_postLaunchReviews_update AFTER UPDATE ON [postLaunchReviews]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'postLaunchReviews', NEW.[id], 'update', rtrim(
    CASE WHEN OLD.[id] IS NOT NEW.[id] THEN 'id,' ELSE '' END ||
    CASE WHEN OLD.[projectId] IS NOT NEW.[projectId] THEN 'projectId,' ELSE '' END ||
    CASE WHEN OLD.[reviewType] IS NOT NEW.[reviewType] THEN 'reviewType,' ELSE '' END ||
    CASE WHEN OLD.[actualRevenue12m] IS NOT NEW.[actualRevenue12m] THEN 'actualRevenue12m,' ELSE '' END ||
    CASE WHEN OLD.[projectedRevenue12m] IS NOT NEW.[projectedRevenue12m] THEN 'projectedRevenue12m,' ELSE '' END ||
    CASE WHEN OLD.[actualCost] IS NOT NEW.[actualCost] THEN 'actualCost,' ELSE '' END ||
    CASE WHEN OLD.[projectedCost] IS NOT NEW.[projectedCost] THEN 'projectedCost,' ELSE '' END ||
    CASE WHEN OLD.[actualTimeline] IS NOT NEW.[actualTimeline] THEN 'actualTimeline,' ELSE '' END ||
    CASE WHEN OLD.[projectedTimeline] IS NOT NEW.[projectedTimeline] THEN 'projectedTimeline,' ELSE '' END ||
    CASE WHEN OLD.[metFinancialObjectives] IS NOT NEW.[metFinancialObjectives] THEN 'metFinancialObjectives,' ELSE '' END ||
    CASE WHEN OLD.[reviewerName] IS NOT NEW.[reviewerName] THEN 'reviewerName,' ELSE '' END ||
    CASE WHEN OLD.[lessonsLearned] IS NOT NEW.[lessonsLearned] THEN 'lessonsLearned,' ELSE '' END ||
    CASE WHEN OLD.[lessonTags] IS NOT NEW.[lessonTags] THEN 'lessonTags,' ELSE '' END ||
    CASE WHEN OLD.[ecoCheck] IS NOT NEW.[ecoCheck] THEN 'ecoCheck,' ELSE '' END ||
    CASE WHEN OLD.[reviewDate] IS NOT NEW.[reviewDate] THEN 'reviewDate,' ELSE '' END ||
    CASE WHEN OLD.[createdAt] IS NOT NEW.[createdAt] THEN 'createdAt,' ELSE '' END ||
    CASE WHEN OLD.[retrospectiveNotes] IS NOT NEW.[retrospectiveNotes] THEN 'retrospectiveNotes,' ELSE '' END ||
    CASE WHEN OLD.[teamDeliveredAsPromised] IS NOT NEW.[teamDeliveredAsPromised] THEN 'teamDeliveredAsPromised,' ELSE '' END ||
    CASE WHEN OLD.[gateApprovedEcv] IS NOT NEW.[gateApprovedEcv] THEN 'gateApprovedEcv,' ELSE '' END ||
    CASE WHEN OLD.[gateApprovedAt] IS NOT NEW.[gateApprovedAt] THEN 'gateApprovedAt,' ELSE '' END, ','));
END;
--> statement-breakpoint
CREATE TRIGGER audit_postLaunchReviews_delete AFTER DELETE ON [postLaunchReviews]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'postLaunchReviews', OLD.[id], 'delete', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_projects_create AFTER INSERT ON [projects]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'projects', NEW.[id], 'create', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_projects_update AFTER UPDATE ON [projects]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'projects', NEW.[id], 'update', rtrim(
    CASE WHEN OLD.[id] IS NOT NEW.[id] THEN 'id,' ELSE '' END ||
    CASE WHEN OLD.[portfolioId] IS NOT NEW.[portfolioId] THEN 'portfolioId,' ELSE '' END ||
    CASE WHEN OLD.[name] IS NOT NEW.[name] THEN 'name,' ELSE '' END ||
    CASE WHEN OLD.[description] IS NOT NEW.[description] THEN 'description,' ELSE '' END ||
    CASE WHEN OLD.[status] IS NOT NEW.[status] THEN 'status,' ELSE '' END ||
    CASE WHEN OLD.[stage] IS NOT NEW.[stage] THEN 'stage,' ELSE '' END ||
    CASE WHEN OLD.[processVariant] IS NOT NEW.[processVariant] THEN 'processVariant,' ELSE '' END ||
    CASE WHEN OLD.[trackType] IS NOT NEW.[trackType] THEN 'trackType,' ELSE '' END ||
    CASE WHEN OLD.[trl] IS NOT NEW.[trl] THEN 'trl,' ELSE '' END ||
    CASE WHEN OLD.[innovationType] IS NOT NEW.[innovationType] THEN 'innovationType,' ELSE '' END ||
    CASE WHEN OLD.[gateNumber] IS NOT NEW.[gateNumber] THEN 'gateNumber,' ELSE '' END ||
    CASE WHEN OLD.[financials] IS NOT NEW.[financials] THEN 'financials,' ELSE '' END ||
    CASE WHEN OLD.[prismEvaluations] IS NOT NEW.[prismEvaluations] THEN 'prismEvaluations,' ELSE '' END ||
    CASE WHEN OLD.[canvas] IS NOT NEW.[canvas] THEN 'canvas,' ELSE '' END ||
    CASE WHEN OLD.[team] IS NOT NEW.[team] THEN 'team,' ELSE '' END ||
    CASE WHEN OLD.[tags] IS NOT NEW.[tags] THEN 'tags,' ELSE '' END ||
    CASE WHEN OLD.[gateReviewRequestedAt] IS NOT NEW.[gateReviewRequestedAt] THEN 'gateReviewRequestedAt,' ELSE '' END ||
    CASE WHEN OLD.[lcaStatus] IS NOT NEW.[lcaStatus] THEN 'lcaStatus,' ELSE '' END ||
    CASE WHEN OLD.[okrIds] IS NOT NEW.[okrIds] THEN 'okrIds,' ELSE '' END ||
    CASE WHEN OLD.[keyResultIds] IS NOT NEW.[keyResultIds] THEN 'keyResultIds,' ELSE '' END ||
    CASE WHEN OLD.[killedAt] IS NOT NEW.[killedAt] THEN 'killedAt,' ELSE '' END ||
    CASE WHEN OLD.[killReason] IS NOT NEW.[killReason] THEN 'killReason,' ELSE '' END ||
    CASE WHEN OLD.[completedAt] IS NOT NEW.[completedAt] THEN 'completedAt,' ELSE '' END ||
    CASE WHEN OLD.[sponsor] IS NOT NEW.[sponsor] THEN 'sponsor,' ELSE '' END ||
    CASE WHEN OLD.[lead] IS NOT NEW.[lead] THEN 'lead,' ELSE '' END ||
    CASE WHEN OLD.[stakeholders] IS NOT NEW.[stakeholders] THEN 'stakeholders,' ELSE '' END ||
    CASE WHEN OLD.[vocEvidenceNotes] IS NOT NEW.[vocEvidenceNotes] THEN 'vocEvidenceNotes,' ELSE '' END ||
    CASE WHEN OLD.[technologyNewness] IS NOT NEW.[technologyNewness] THEN 'technologyNewness,' ELSE '' END ||
    CASE WHEN OLD.[marketNewness] IS NOT NEW.[marketNewness] THEN 'marketNewness,' ELSE '' END ||
    CASE WHEN OLD.[startDate] IS NOT NEW.[startDate] THEN 'startDate,' ELSE '' END ||
    CASE WHEN OLD.[stageChangedAt] IS NOT NEW.[stageChangedAt] THEN 'stageChangedAt,' ELSE '' END ||
    CASE WHEN OLD.[nextGateDate] IS NOT NEW.[nextGateDate] THEN 'nextGateDate,' ELSE '' END ||
    CASE WHEN OLD.[targetLaunchDate] IS NOT NEW.[targetLaunchDate] THEN 'targetLaunchDate,' ELSE '' END ||
    CASE WHEN OLD.[actualLaunchDate] IS NOT NEW.[actualLaunchDate] THEN 'actualLaunchDate,' ELSE '' END ||
    CASE WHEN OLD.[projectedGateDates] IS NOT NEW.[projectedGateDates] THEN 'projectedGateDates,' ELSE '' END ||
    CASE WHEN OLD.[hitRateMet] IS NOT NEW.[hitRateMet] THEN 'hitRateMet,' ELSE '' END ||
    CASE WHEN OLD.[postLaunchReviewComplete] IS NOT NEW.[postLaunchReviewComplete] THEN 'postLaunchReviewComplete,' ELSE '' END ||
    CASE WHEN OLD.[charter] IS NOT NEW.[charter] THEN 'charter,' ELSE '' END ||
    CASE WHEN OLD.[customerQualifications] IS NOT NEW.[customerQualifications] THEN 'customerQualifications,' ELSE '' END ||
    CASE WHEN OLD.[risks] IS NOT NEW.[risks] THEN 'risks,' ELSE '' END ||
    CASE WHEN OLD.[assumptions] IS NOT NEW.[assumptions] THEN 'assumptions,' ELSE '' END ||
    CASE WHEN OLD.[mrl] IS NOT NEW.[mrl] THEN 'mrl,' ELSE '' END ||
    CASE WHEN OLD.[scaleUpStage] IS NOT NEW.[scaleUpStage] THEN 'scaleUpStage,' ELSE '' END ||
    CASE WHEN OLD.[endMarkets] IS NOT NEW.[endMarkets] THEN 'endMarkets,' ELSE '' END ||
    CASE WHEN OLD.[sustainability] IS NOT NEW.[sustainability] THEN 'sustainability,' ELSE '' END ||
    CASE WHEN OLD.[createdAt] IS NOT NEW.[createdAt] THEN 'createdAt,' ELSE '' END, ','));
END;
--> statement-breakpoint
CREATE TRIGGER audit_projects_delete AFTER DELETE ON [projects]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'projects', OLD.[id], 'delete', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_scenarioProjects_create AFTER INSERT ON [scenarioProjects]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'scenarioProjects', NEW.[scenarioId] || '/' || NEW.[projectId], 'create', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_scenarioProjects_update AFTER UPDATE ON [scenarioProjects]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'scenarioProjects', NEW.[scenarioId] || '/' || NEW.[projectId], 'update', rtrim(
    CASE WHEN OLD.[scenarioId] IS NOT NEW.[scenarioId] THEN 'scenarioId,' ELSE '' END ||
    CASE WHEN OLD.[projectId] IS NOT NEW.[projectId] THEN 'projectId,' ELSE '' END, ','));
END;
--> statement-breakpoint
CREATE TRIGGER audit_scenarioProjects_delete AFTER DELETE ON [scenarioProjects]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'scenarioProjects', OLD.[scenarioId] || '/' || OLD.[projectId], 'delete', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_scenarios_create AFTER INSERT ON [scenarios]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'scenarios', NEW.[id], 'create', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_scenarios_update AFTER UPDATE ON [scenarios]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'scenarios', NEW.[id], 'update', rtrim(
    CASE WHEN OLD.[id] IS NOT NEW.[id] THEN 'id,' ELSE '' END ||
    CASE WHEN OLD.[name] IS NOT NEW.[name] THEN 'name,' ELSE '' END ||
    CASE WHEN OLD.[optimizer] IS NOT NEW.[optimizer] THEN 'optimizer,' ELSE '' END ||
    CASE WHEN OLD.[createdAt] IS NOT NEW.[createdAt] THEN 'createdAt,' ELSE '' END, ','));
END;
--> statement-breakpoint
CREATE TRIGGER audit_scenarios_delete AFTER DELETE ON [scenarios]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'scenarios', OLD.[id], 'delete', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_scorecardRaters_create AFTER INSERT ON [scorecardRaters]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'scorecardRaters', NEW.[scorecardId] || '/' || NEW.[id], 'create', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_scorecardRaters_update AFTER UPDATE ON [scorecardRaters]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'scorecardRaters', NEW.[scorecardId] || '/' || NEW.[id], 'update', rtrim(
    CASE WHEN OLD.[id] IS NOT NEW.[id] THEN 'id,' ELSE '' END ||
    CASE WHEN OLD.[scorecardId] IS NOT NEW.[scorecardId] THEN 'scorecardId,' ELSE '' END ||
    CASE WHEN OLD.[name] IS NOT NEW.[name] THEN 'name,' ELSE '' END ||
    CASE WHEN OLD.[role] IS NOT NEW.[role] THEN 'role,' ELSE '' END ||
    CASE WHEN OLD.[userId] IS NOT NEW.[userId] THEN 'userId,' ELSE '' END ||
    CASE WHEN OLD.[scoredAt] IS NOT NEW.[scoredAt] THEN 'scoredAt,' ELSE '' END ||
    CASE WHEN OLD.[sortOrder] IS NOT NEW.[sortOrder] THEN 'sortOrder,' ELSE '' END, ','));
END;
--> statement-breakpoint
CREATE TRIGGER audit_scorecardRaters_delete AFTER DELETE ON [scorecardRaters]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'scorecardRaters', OLD.[scorecardId] || '/' || OLD.[id], 'delete', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_scorecardScores_create AFTER INSERT ON [scorecardScores]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'scorecardScores', NEW.[scorecardId] || '/' || NEW.[raterId] || '/' || NEW.[itemId], 'create', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_scorecardScores_update AFTER UPDATE ON [scorecardScores]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'scorecardScores', NEW.[scorecardId] || '/' || NEW.[raterId] || '/' || NEW.[itemId], 'update', rtrim(
    CASE WHEN OLD.[scorecardId] IS NOT NEW.[scorecardId] THEN 'scorecardId,' ELSE '' END ||
    CASE WHEN OLD.[raterId] IS NOT NEW.[raterId] THEN 'raterId,' ELSE '' END ||
    CASE WHEN OLD.[itemId] IS NOT NEW.[itemId] THEN 'itemId,' ELSE '' END ||
    CASE WHEN OLD.[score] IS NOT NEW.[score] THEN 'score,' ELSE '' END, ','));
END;
--> statement-breakpoint
CREATE TRIGGER audit_scorecardScores_delete AFTER DELETE ON [scorecardScores]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'scorecardScores', OLD.[scorecardId] || '/' || OLD.[raterId] || '/' || OLD.[itemId], 'delete', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_scorecards_create AFTER INSERT ON [scorecards]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'scorecards', NEW.[id], 'create', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_scorecards_update AFTER UPDATE ON [scorecards]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'scorecards', NEW.[id], 'update', rtrim(
    CASE WHEN OLD.[id] IS NOT NEW.[id] THEN 'id,' ELSE '' END ||
    CASE WHEN OLD.[projectId] IS NOT NEW.[projectId] THEN 'projectId,' ELSE '' END ||
    CASE WHEN OLD.[kind] IS NOT NEW.[kind] THEN 'kind,' ELSE '' END ||
    CASE WHEN OLD.[gateNumber] IS NOT NEW.[gateNumber] THEN 'gateNumber,' ELSE '' END ||
    CASE WHEN OLD.[createdAt] IS NOT NEW.[createdAt] THEN 'createdAt,' ELSE '' END, ','));
END;
--> statement-breakpoint
CREATE TRIGGER audit_scorecards_delete AFTER DELETE ON [scorecards]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'scorecards', OLD.[id], 'delete', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_session_create AFTER INSERT ON [session]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), NEW.userId),
    'session', NEW.[id], 'create', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_session_delete AFTER DELETE ON [session]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), OLD.userId),
    'session', OLD.[id], 'delete', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_settings_create AFTER INSERT ON [settings]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'settings', NEW.[id], 'create', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_settings_update AFTER UPDATE ON [settings]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'settings', NEW.[id], 'update', rtrim(
    CASE WHEN OLD.[id] IS NOT NEW.[id] THEN 'id,' ELSE '' END ||
    CASE WHEN OLD.[key] IS NOT NEW.[key] THEN 'key,' ELSE '' END ||
    CASE WHEN OLD.[value] IS NOT NEW.[value] THEN 'value,' ELSE '' END, ','));
END;
--> statement-breakpoint
CREATE TRIGGER audit_settings_delete AFTER DELETE ON [settings]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), 'system'),
    'settings', OLD.[id], 'delete', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_twoFactor_create AFTER INSERT ON [twoFactor]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), NEW.userId),
    'twoFactor', NEW.[id], 'create', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_twoFactor_update AFTER UPDATE ON [twoFactor]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), NEW.userId),
    'twoFactor', NEW.[id], 'update', rtrim(
    CASE WHEN OLD.[id] IS NOT NEW.[id] THEN 'id,' ELSE '' END ||
    CASE WHEN OLD.[userId] IS NOT NEW.[userId] THEN 'userId,' ELSE '' END ||
    CASE WHEN OLD.[secret] IS NOT NEW.[secret] THEN 'secret,' ELSE '' END ||
    CASE WHEN OLD.[backupCodes] IS NOT NEW.[backupCodes] THEN 'backupCodes,' ELSE '' END ||
    CASE WHEN OLD.[verified] IS NOT NEW.[verified] THEN 'verified,' ELSE '' END ||
    CASE WHEN OLD.[failedVerificationCount] IS NOT NEW.[failedVerificationCount] THEN 'failedVerificationCount,' ELSE '' END ||
    CASE WHEN OLD.[lockedUntil] IS NOT NEW.[lockedUntil] THEN 'lockedUntil,' ELSE '' END, ','));
END;
--> statement-breakpoint
CREATE TRIGGER audit_twoFactor_delete AFTER DELETE ON [twoFactor]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), OLD.userId),
    'twoFactor', OLD.[id], 'delete', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_user_create AFTER INSERT ON [user]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), NEW.id),
    'user', NEW.[id], 'create', '');
END;
--> statement-breakpoint
CREATE TRIGGER audit_user_update AFTER UPDATE ON [user]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), NEW.id),
    'user', NEW.[id], 'update', rtrim(
    CASE WHEN OLD.[id] IS NOT NEW.[id] THEN 'id,' ELSE '' END ||
    CASE WHEN OLD.[name] IS NOT NEW.[name] THEN 'name,' ELSE '' END ||
    CASE WHEN OLD.[email] IS NOT NEW.[email] THEN 'email,' ELSE '' END ||
    CASE WHEN OLD.[emailVerified] IS NOT NEW.[emailVerified] THEN 'emailVerified,' ELSE '' END ||
    CASE WHEN OLD.[image] IS NOT NEW.[image] THEN 'image,' ELSE '' END ||
    CASE WHEN OLD.[role] IS NOT NEW.[role] THEN 'role,' ELSE '' END ||
    CASE WHEN OLD.[twoFactorEnabled] IS NOT NEW.[twoFactorEnabled] THEN 'twoFactorEnabled,' ELSE '' END ||
    CASE WHEN OLD.[createdAt] IS NOT NEW.[createdAt] THEN 'createdAt,' ELSE '' END, ','));
END;
--> statement-breakpoint
CREATE TRIGGER audit_user_delete AFTER DELETE ON [user]
BEGIN
  INSERT INTO auditEvents (at, actor, entity, recordId, action, fields)
  VALUES (CAST(unixepoch('subsec') * 1000 AS INTEGER), coalesce((SELECT actor FROM auditContext WHERE id = 1), OLD.id),
    'user', OLD.[id], 'delete', '');
END;
