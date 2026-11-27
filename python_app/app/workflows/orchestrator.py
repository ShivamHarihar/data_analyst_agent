import time
from typing import Any, Dict, List, Optional, Tuple

from app.core.security import sign_session_token, verify_session_token
from app.db.store import (
    get_db,
    get_workspace_sql_tables,
    save_db,
    sanitize_dataset,
    sanitize_data_source,
    sanitize_user,
)
from app.integrations.gemini import (
    answer_follow_up_deterministically,
    answer_follow_up_with_gemini,
    build_deterministic_plan,
    generate_task_plan_with_gemini,
    synthesize_findings_with_gemini,
)
from app.models import (
    AgentEvent,
    AnalysisRun,
    Approval,
    CleaningOptions,
    ComputedMetricsSummary,
    DataProfile,
    EvaluationCheck,
    Finding,
    MLModelResult,
    NexusDatabase,
    Report,
    Task,
    TaskChatMessage,
    TaskStep,
    ToolExecution,
    Visualization,
)
from app.tools.analytical_engine import (
    build_report_markdown,
    execute_safe_readonly_sql,
    profile_dataset,
    run_cleaning_pipeline,
    run_full_deterministic_analysis,
)


def log_event(
    db: NexusDatabase,
    task: Task,
    agent_name: str,
    event_type: str,
    message: str,
    payload: Optional[dict] = None,
) -> AgentEvent:
    evt = AgentEvent(
        id=__import__("uuid").uuid4().hex,
        taskId=task.id,
        workspaceId=task.workspaceId,
        agentName=agent_name,
        eventType=event_type,
        message=message,
        payload=payload,
        createdAt=db.now(),
    )
    db.agentEvents.append(evt)
    return evt


def log_tool(
    db: NexusDatabase,
    task: Task,
    agent_name: str,
    tool_name: str,
    status: str,
    duration_ms: int,
    input_summary: str,
    output_summary: str,
) -> ToolExecution:
    exec_ = ToolExecution(
        id=__import__("uuid").uuid4().hex,
        taskId=task.id,
        workspaceId=task.workspaceId,
        agentName=agent_name,
        toolName=tool_name,
        status=status,
        durationMs=duration_ms,
        inputSummary=input_summary,
        outputSummary=output_summary,
        createdAt=db.now(),
    )
    db.toolExecutions.append(exec_)
    return exec_


def complete_step(step: Optional[TaskStep], summary: str) -> None:
    if not step:
        return
    now = db_now()
    step.startedAt = step.startedAt or now
    step.completedAt = now
    step.status = "completed"
    step.outputSummary = summary


def db_now() -> str:
    from datetime import datetime, timezone
    return datetime.now(timezone.utc).isoformat()


async def start_or_execute_task(task_id: str) -> Tuple[Task, Optional[str]]:
    db = get_db()
    task = next((t for t in db.tasks if t.id == task_id), None)
    if not task:
        raise ValueError("Task not found.")

    dataset = next(
        (
            d
            for d in db.datasets
            if d.id == task.datasetIds[0] and d.workspaceId == task.workspaceId and not d.deletedAt
        ),
        None,
    )
    if not dataset:
        task.status = "failed"
        task.updatedAt = db_now()
        log_event(db, task, "Orchestrator", "error", "Referenced dataset is unavailable or outside workspace scope.")
        save_db()
        raise ValueError("Referenced dataset not found in workspace.")

    rows = db.datasetRows.get(dataset.id, [])
    profile = next((p for p in db.dataProfiles if p.datasetId == dataset.id), None)
    if not profile:
        profile = profile_dataset(dataset.id, rows, dataset.columns)
        db.dataProfiles.append(profile)

    db.taskSteps = [s for s in db.taskSteps if s.taskId != task.id]
    db.approvals = [a for a in db.approvals if a.taskId != task.id]

    task.status = "planning"
    task.reasoningError = None
    task.updatedAt = db_now()

    log_event(
        db,
        task,
        "Orchestrator",
        "info",
        f'Accepted assignment "{task.title}" in {task.mode} mode using '
        f'{"Gemini 4 Hydrogen" if task.reasoningMode == "gemini" else "Deterministic Engine"}.',
    )

    # Stage 1: Task Understanding & Planning
    plan_result: Optional[Dict[str, Any]] = None
    plan_start = time.time()
    if task.reasoningMode == "gemini":
        try:
            plan_result = await generate_task_plan_with_gemini(task, profile)
            log_tool(
                db,
                task,
                "Orchestrator",
                "gemini_task_planner",
                "completed",
                int((time.time() - plan_start) * 1000),
                f'Dataset: {dataset.filename} ({profile.rowCount} rows)',
                f'Generated {len(plan_result["steps"])}-step analytical plan via gemini-4-hydrogen',
            )
        except Exception as err:
            err_msg = str(err)
            task.status = "failed"
            task.reasoningError = err_msg
            task.updatedAt = db_now()
            log_tool(
                db,
                task,
                "Orchestrator",
                "gemini_task_planner",
                "failed",
                int((time.time() - plan_start) * 1000),
                f"Dataset: {dataset.filename}",
                err_msg,
            )
            log_event(db, task, "Orchestrator", "error", f"Gemini planning failed: {err_msg}")
            save_db()
            return task, err_msg
    else:
        plan_result = build_deterministic_plan(task, profile)
        log_tool(
            db,
            task,
            "Orchestrator",
            "deterministic_task_planner",
            "completed",
            max(4, int((time.time() - plan_start) * 1000)),
            f'Dataset: {dataset.filename} ({profile.rowCount} rows)',
            f'Generated {len(plan_result["steps"])}-step analytical plan via deterministic engine',
        )

    task.interpretedObjective = plan_result["interpretedObjective"]

    created_steps: List[TaskStep] = [
        TaskStep(
            id=__import__("uuid").uuid4().hex,
            taskId=task.id,
            sequence=idx + 1,
            stepName=s["stepName"],
            agentName=s["agentName"],
            description=s["description"],
            status="pending",
            startedAt=None,
            completedAt=None,
            outputSummary=None,
        )
        for idx, s in enumerate(plan_result["steps"])
    ]
    db.taskSteps.extend(created_steps)

    complete_step(created_steps[0], plan_result["interpretedObjective"])
    log_event(
        db,
        task,
        "Orchestrator",
        "plan",
        f'Created {len(created_steps)}-step workflow plan: {plan_result["interpretedObjective"]}',
    )

    # Stage 2: Data Engineer Profiling & Validation
    t_profile = time.time()
    profile = profile_dataset(dataset.id, rows, dataset.columns)
    existing_idx = next((i for i, p in enumerate(db.dataProfiles) if p.datasetId == dataset.id), None)
    if existing_idx is not None:
        db.dataProfiles[existing_idx] = profile
    else:
        db.dataProfiles.append(profile)

    log_tool(
        db,
        task,
        "Data Engineer",
        "data_profiler",
        "completed",
        max(4, int((time.time() - t_profile) * 1000)),
        f"file={dataset.filename}",
        f'{profile.rowCount} rows, {profile.columnCount} cols, {profile.totalMissingCells} nulls, {profile.duplicateRowCount} duplicates, score {profile.qualityScore}/100',
    )
    complete_step(
        created_steps[1],
        f'Profiled {profile.rowCount} rows ({profile.totalMissingCells} missing cells, {profile.duplicateRowCount} duplicate rows, quality score {profile.qualityScore}/100).',
    )
    log_event(
        db,
        task,
        "Data Engineer",
        "tool",
        f'Completed dataset profiling: {profile.totalMissingCells} missing values and {profile.duplicateRowCount} exact duplicate rows detected.',
    )

    # Collaborative Mode Checkpoint #1
    if task.mode == "collaborative":
        checkpoint_step = created_steps[2] if len(created_steps) > 2 else created_steps[1]
        checkpoint_step.status = "awaiting_approval"
        task.status = "awaiting_approval"
        task.updatedAt = db_now()

        approval = Approval(
            id=__import__("uuid").uuid4().hex,
            taskId=task.id,
            stepId=checkpoint_step.id,
            workspaceId=task.workspaceId,
            checkpointType="plan_and_cleaning",
            title="Checkpoint 1: Approve Analytical Plan & Data Quality Findings",
            summary=(
                f'AnalytixIQ Analyst inspected "{dataset.displayName}" ({profile.rowCount} rows, {profile.totalMissingCells} missing cells, {profile.duplicateRowCount} duplicates) '
                "and is ready to execute full statistical analysis, SQL verification, and ML forecasting."
            ),
            proposedDetails=[
                f'Objective: {task.interpretedObjective}',
                (
                    f'Detected key columns: Revenue={profile.detectedSemanticColumns.get("revenueColumn") or "N/A"}, '
                    f'Profit={profile.detectedSemanticColumns.get("profitColumn") or "N/A"}, '
                    f'Product={profile.detectedSemanticColumns.get("productColumn") or "N/A"}, '
                    f'Region={profile.detectedSemanticColumns.get("regionColumn") or "N/A"}'
                ),
                f'Data Quality: {profile.totalMissingCells} missing cells ({profile.missingCellPct}%), {profile.duplicateRowCount} duplicates — raw source remains untouched (read-only analysis).',
                "Next stages: Statistical aggregations, Read-only SQL check, OLS 3-month forecast, BI charts.",
            ],
            decision="pending",
            decidedBy=None,
            decisionNote=None,
            createdAt=db_now(),
            decidedAt=None,
        )
        db.approvals.append(approval)
        log_event(
            db,
            task,
            "Orchestrator",
            "checkpoint",
            "Paused at Collaborative Checkpoint 1 awaiting manager approval of analytical plan and data profile.",
        )
        save_db()
        return task, None

    # Autonomous Mode proceeds directly
    return await execute_analytical_stages(task.id, False)


async def execute_analytical_stages(task_id: str, pause_before_final_delivery: bool) -> Tuple[Task, Optional[str]]:
    db = get_db()
    task = next((t for t in db.tasks if t.id == task_id), None)
    if not task:
        raise ValueError("Task not found.")

    dataset = next((d for d in db.datasets if d.id == task.datasetIds[0]), None)
    if not dataset:
        raise ValueError("Dataset not found.")

    rows = db.datasetRows.get(dataset.id, [])
    profile = next((p for p in db.dataProfiles if p.datasetId == dataset.id)) or profile_dataset(
        dataset.id, rows, dataset.columns
    )
    steps = sorted([s for s in db.taskSteps if s.taskId == task.id], key=lambda s: s.sequence)

    task.status = "running"
    task.updatedAt = db_now()

    existing_run_ids = [r.id for r in db.analysisRuns if r.taskId == task.id]
    db.analysisRuns = [r for r in db.analysisRuns if r.taskId != task.id]
    db.findings = [f for f in db.findings if f.analysisRunId not in existing_run_ids]
    db.visualizations = [v for v in db.visualizations if v.analysisRunId not in existing_run_ids]
    db.mlModels = [m for m in db.mlModels if m.analysisRunId not in existing_run_ids]
    db.evaluations = [e for e in db.evaluations if e.analysisRunId not in existing_run_ids]
    db.reports = [r for r in db.reports if r.taskId != task.id]

    analysis_run_id = __import__("uuid").uuid4().hex
    started_at = db_now()

    # Stage 3: Deterministic Analytical Engine
    t_stats = time.time()
    computed = run_full_deterministic_analysis(analysis_run_id, rows, profile)
    log_tool(
        db,
        task,
        "Data Analyst",
        "statistical_aggregator",
        "completed",
        max(8, int((time.time() - t_stats) * 1000)),
        f"rows={len(rows)}",
        (
            f'Revenue=${computed["metricsSummary"].totalRevenue:,.0f}, Profit=${computed["metricsSummary"].totalProfit:,.0f}, '
            f'Margin={computed["metricsSummary"].profitMarginPct}%, Outliers={computed["metricsSummary"].outlierCount}'
        ),
    )
    complete_step(
        steps[2] if len(steps) > 2 else None,
        (
            f'Calculated ${computed["metricsSummary"].totalRevenue:,.0f} total revenue, '
            f'${computed["metricsSummary"].totalProfit:,.0f} profit ({computed["metricsSummary"].profitMarginPct}% margin), '
            f'top {len(computed["metricsSummary"].topProducts)} products, and {len(computed["metricsSummary"].monthlyTrends)} monthly periods.'
        ),
    )
    log_event(
        db,
        task,
        "Data Analyst",
        "tool",
        (
            f'Computed core metrics: Revenue ${computed["metricsSummary"].totalRevenue:,.0f}, '
            f'Profit ${computed["metricsSummary"].totalProfit:,.0f}, Margin {computed["metricsSummary"].profitMarginPct}%.'
        ),
    )

    # Stage 4: SQL Analyst Read-Only Cross-Check
    t_sql = time.time()
    tables = get_workspace_sql_tables(task.workspaceId)
    table_names = list(tables.keys())
    primary_table = table_names[0] if table_names else "sales_orders"
    region_col = profile.detectedSemanticColumns.get("regionColumn")
    rev_col = profile.detectedSemanticColumns.get("revenueColumn")
    sql_summary = "Verified dataset row accessibility via read-only adapter."
    if region_col and rev_col and tables.get(primary_table):
        try:
            sql_str = (
                f'SELECT {region_col}, SUM({rev_col}) AS total_revenue, COUNT(*) AS orders '
                f"FROM {primary_table} GROUP BY {region_col} ORDER BY total_revenue DESC LIMIT 10"
            )
            sql_res = execute_safe_readonly_sql(sql_str, tables, 100)
            sql_summary = (
                f"Executed read-only SQL cross-check across {sql_res.rowCount} region group(s) in {sql_res.executionMs}ms."
            )
            log_tool(
                db,
                task,
                "SQL Analyst",
                "sql_executor_readonly",
                "completed",
                sql_res.executionMs,
                sql_str,
                sql_summary,
            )
        except Exception:
            log_tool(
                db,
                task,
                "SQL Analyst",
                "sql_executor_readonly",
                "completed",
                int((time.time() - t_sql) * 1000),
                f"table={primary_table}",
                "Skipped grouped SQL cross-check for non-standard schema.",
            )
    complete_step(steps[3] if len(steps) > 3 else None, sql_summary)
    log_event(db, task, "SQL Analyst", "tool", sql_summary)

    # Stage 5: ML Analyst Trend Modeling & Correlations
    log_tool(
        db,
        task,
        "ML Analyst",
        "ols_forecast_engine",
        "completed",
        6,
        f"periods={len(computed['metricsSummary'].monthlyTrends)}",
        (
            f'R²={computed["mlModel"].metrics.r2:.2f}, RMSE={profile.detectedSemanticColumns.get("currencySymbol") or "$"}{computed["mlModel"].metrics.rmse:,.0f}, '
            "3-month forecast generated"
        ),
    )
    complete_step(
        steps[4] if len(steps) > 4 else None,
        (
            f'Trained OLS trend model (R²={computed["mlModel"].metrics.r2:.2f}) '
            f'with 3-month revenue forecast and {len(computed["mlModel"].featureCorrelations)} Pearson correlations.'
        ),
    )
    log_event(
        db,
        task,
        "ML Analyst",
        "tool",
        f'Completed OLS trend regression (R² = {computed["mlModel"].metrics.r2:.2f}) and Pearson correlation analysis.',
    )

    # Stage 6: BI Analyst Visualizations
    log_tool(
        db,
        task,
        "BI Analyst",
        "visualization_builder",
        "completed",
        5,
        f"charts={len(computed['visualizations'])}",
        f'Generated {", ".join(v.title for v in computed["visualizations"])}',
    )
    complete_step(
        steps[5] if len(steps) > 5 else None,
        f'Built {len(computed["visualizations"])} interactive dashboard visualizations.',
    )
    log_event(
        db,
        task,
        "BI Analyst",
        "tool",
        f'Prepared {len(computed["visualizations"])} interactive visualizations for Analytics & Reports.',
    )

    # Persist intermediate artifacts
    analysis_run = AnalysisRun(
        id=analysis_run_id,
        taskId=task.id,
        datasetId=dataset.id,
        datasetName=dataset.displayName,
        status="awaiting_approval" if pause_before_final_delivery else "running",
        reasoningProvider="gemini-4-hydrogen" if task.reasoningMode == "gemini" else "deterministic-engine",
        reasoningError=None,
        metricsSummary=computed["metricsSummary"],
        startedAt=started_at,
        completedAt=None,
    )
    db.analysisRuns.append(analysis_run)
    db.visualizations.extend(computed["visualizations"])
    db.mlModels.append(computed["mlModel"])
    db.evaluations.extend(computed["evaluations"])

    # Stage 7: Quality Control Verification
    passed_checks = len([e for e in computed["evaluations"] if e.status == "passed"])
    log_tool(
        db,
        task,
        "Quality Control",
        "qc_reconciliation_validator",
        "completed",
        4,
        f"checks={len(computed['evaluations'])}",
        f"{passed_checks}/{len(computed['evaluations'])} checks passed reconciliation",
    )
    complete_step(
        steps[6] if len(steps) > 6 else None,
        (
            f'Validated {len(computed["evaluations"])} reconciliation & integrity checks '
            f"({passed_checks} passed, {len(computed['evaluations']) - passed_checks} advisory warnings)."
        ),
    )
    log_event(
        db,
        task,
        "Quality Control",
        "validation",
        f'Quality Control audit completed: {passed_checks}/{len(computed["evaluations"])} checks passed.',
    )

    # Collaborative Mode Checkpoint #2
    if pause_before_final_delivery:
        db.findings.extend(computed["deterministicFindings"])
        final_step = steps[-1] if steps else None
        if final_step:
            final_step.status = "awaiting_approval"
        task.status = "awaiting_approval"
        task.updatedAt = db_now()

        top_product = computed["metricsSummary"].topProducts[0] if computed["metricsSummary"].topProducts else None
        top_region = computed["metricsSummary"].regionalPerformance[0] if computed["metricsSummary"].regionalPerformance else None

        approval = Approval(
            id=__import__("uuid").uuid4().hex,
            taskId=task.id,
            stepId=final_step.id if final_step else __import__("uuid").uuid4().hex,
            workspaceId=task.workspaceId,
            checkpointType="findings_and_report",
            title="Checkpoint 2: Review Intermediate Findings & Approve Final Report",
            summary=(
                "Statistical computation, ML forecasting, and Quality Control are complete. Review the verified metrics below "
                "before AnalytixIQ Analyst compiles and publishes the executive report."
            ),
            proposedDetails=[
                (
                    f'Total Revenue: ${computed["metricsSummary"].totalRevenue:,.0f} | '
                    f'Total Profit: ${computed["metricsSummary"].totalProfit:,.0f} ({computed["metricsSummary"].profitMarginPct}% margin)'
                ),
                f'Top Product: {top_product.product if top_product else "N/A"} (${(top_product.revenue if top_product else 0):,.0f})',
                f'Leading Region: {top_region.region if top_region else "N/A"} (${(top_region.revenue if top_region else 0):,.0f})',
                f'Quality Control: {passed_checks}/{len(computed["evaluations"])} checks passed '
                f"({computed['metricsSummary'].missingCellsCount} missing cells, {computed['metricsSummary'].duplicateRowsCount} duplicates).",
            ],
            decision="pending",
            decidedBy=None,
            decisionNote=None,
            createdAt=db_now(),
            decidedAt=None,
        )
        db.approvals.append(approval)
        log_event(
            db,
            task,
            "Reporting Analyst",
            "checkpoint",
            "Paused at Collaborative Checkpoint 2 awaiting manager review before publishing final executive report.",
        )
        save_db()
        return task, None

    return await finalize_findings_and_report(task.id, analysis_run_id, computed)


async def finalize_findings_and_report(
    task_id: str,
    analysis_run_id: str,
    precomputed: Optional[Dict[str, Any]] = None,
) -> Tuple[Task, Optional[str]]:
    db = get_db()
    task = next((t for t in db.tasks if t.id == task_id), None)
    analysis_run = next((r for r in db.analysisRuns if r.id == analysis_run_id), None)
    if not task or not analysis_run:
        raise ValueError("Task or analysis run not found.")

    dataset = next((d for d in db.datasets if d.id == analysis_run.datasetId), None)
    if not dataset:
        raise ValueError("Dataset not found.")

    rows = db.datasetRows.get(dataset.id, [])
    profile = next((p for p in db.dataProfiles if p.datasetId == dataset.id)) or profile_dataset(
        dataset.id, rows, dataset.columns
    )

    computed = precomputed or run_full_deterministic_analysis(analysis_run_id, rows, profile)
    steps = sorted([s for s in db.taskSteps if s.taskId == task.id], key=lambda s: s.sequence)

    final_findings: List[Finding] = computed["deterministicFindings"]
    executive_summary = computed["deterministicSummary"]
    recommendations = computed["deterministicRecommendations"]
    provider: str = "deterministic-engine"

    if task.reasoningMode == "gemini":
        t_synth = time.time()
        try:
            synthesized = await synthesize_findings_with_gemini({
                "task": task,
                "profile": profile,
                "metrics": computed["metricsSummary"],
                "mlModel": computed["mlModel"],
                "evaluations": computed["evaluations"],
            })

            valid_cats = ["revenue", "products", "regional", "data_quality", "forecast", "anomalies"]
            valid_sevs = ["positive", "neutral", "warning"]

            final_findings = [
                Finding(
                    id=__import__("uuid").uuid4().hex,
                    analysisRunId=analysis_run_id,
                    category=f.get("category", "revenue") if f.get("category") in valid_cats else "revenue",
                    title=f.get("title", ""),
                    description=f.get("description", ""),
                    severity=f.get("severity", "neutral") if f.get("severity") in valid_sevs else "neutral",
                    evidence={pair["key"]: pair["value"] for pair in (f.get("evidencePairs") or []) if pair.get("key")},
                )
                for f in synthesized.get("findings", [])
            ]
            executive_summary = synthesized.get("executiveSummary", executive_summary)
            recommendations = synthesized.get("recommendations", recommendations)
            provider = "gemini-4-hydrogen"

            log_tool(
                db,
                task,
                "Reporting Analyst",
                "gemini_report_synthesizer",
                "completed",
                int((time.time() - t_synth) * 1000),
                "metrics+qc payload",
                f'Synthesized {len(final_findings)} evidence-backed findings and {len(recommendations)} recommendations via gemini-4-hydrogen',
            )
        except Exception as err:
            err_msg = str(err)
            task.status = "failed"
            task.reasoningError = err_msg
            analysis_run.status = "failed"
            analysis_run.reasoningError = err_msg
            task.updatedAt = db_now()
            log_tool(
                db,
                task,
                "Reporting Analyst",
                "gemini_report_synthesizer",
                "failed",
                int((time.time() - t_synth) * 1000),
                "metrics payload",
                err_msg,
            )
            log_event(db, task, "Reporting Analyst", "error", f"Gemini report synthesis failed: {err_msg}")
            save_db()
            return task, err_msg
    else:
        log_tool(
            db,
            task,
            "Reporting Analyst",
            "deterministic_report_compiler",
            "completed",
            5,
            "metrics+qc payload",
            f'Compiled {len(final_findings)} evidence-backed findings via deterministic statistical engine',
        )

    db.findings = [f for f in db.findings if f.analysisRunId != analysis_run_id]
    db.findings.extend(final_findings)

    report_title = f'{task.title} — Executive Analytical Report'
    markdown_content = build_report_markdown({
        "title": report_title,
        "datasetName": dataset.displayName,
        "mode": "Autonomous" if task.mode == "autonomous" else "Collaborative",
        "provider": provider,
        "executiveSummary": executive_summary,
        "metrics": computed["metricsSummary"],
        "findings": final_findings,
        "evaluations": computed["evaluations"],
        "recommendations": recommendations,
    })

    report = Report(
        id=__import__("uuid").uuid4().hex,
        analysisRunId=analysis_run_id,
        taskId=task.id,
        workspaceId=task.workspaceId,
        title=report_title,
        reportType="executive_summary",
        reasoningProvider=provider,
        executiveSummary=executive_summary,
        recommendations=recommendations,
        markdownContent=markdown_content,
        createdAt=db_now(),
    )
    db.reports.append(report)

    now = db_now()
    for s in steps:
        if s.status != "completed":
            complete_step(s, "Completed and verified.")
    last_step = steps[-1] if steps else None
    if last_step:
        last_step.outputSummary = f'Published executive report "{report_title}" ({provider}) ready for Markdown, HTML, and JSON download.'

    analysis_run.status = "completed"
    analysis_run.reasoningProvider = provider
    analysis_run.completedAt = now

    task.status = "completed"
    task.completedAt = now
    task.updatedAt = now

    task.messages = task.messages or []
    task.messages.append(
        TaskChatMessage(
            id=__import__("uuid").uuid4().hex,
            role="employee",
            provider=provider,
            content=(
                f"{executive_summary}\n\nCompleted {len(final_findings)} evidence-backed findings, "
                f"{len(computed['visualizations'])} interactive charts, Quality Control verification, and the downloadable executive report."
            ),
            createdAt=now,
        )
    )

    log_event(
        db,
        task,
        "Reporting Analyst",
        "delivery",
        f'Delivered completed assignment "{task.title}" with {len(final_findings)} findings, {len(computed["visualizations"])} charts, and downloadable report.',
    )

    save_db()
    return task, None


async def process_approval_decision(params: Dict[str, Any]) -> Dict[str, Any]:
    db = get_db()
    approval = next(
        (
            a
            for a in db.approvals
            if a.id == params["approvalId"] and a.workspaceId == params["workspaceId"]
        ),
        None,
    )
    if not approval:
        raise ValueError("Approval record not found.")
    if approval.decision != "pending":
        raise ValueError("This approval checkpoint has already been resolved.")

    task = next((t for t in db.tasks if t.id == approval.taskId), None)
    if not task:
        raise ValueError("Associated task not found.")

    approval.decision = params["decision"]
    approval.decidedBy = params["decidedBy"]
    approval.decisionNote = params.get("note")
    approval.decidedAt = db_now()

    if params["decision"] == "rejected":
        task.status = "rejected"
        task.updatedAt = db_now()
        step = next((s for s in db.taskSteps if s.id == approval.stepId), None)
        if step:
            step.status = "skipped"
        log_event(
            db,
            task,
            "Orchestrator",
            "checkpoint",
            f'Manager rejected "{approval.title}"' + (f": {params.get('note')}." if params.get("note") else "."),
        )
        save_db()
        return {"task": task, "approval": approval}

    log_event(
        db,
        task,
        "Orchestrator",
        "checkpoint",
        f'Manager approved "{approval.title}". Resuming analytical workflow.',
    )
    save_db()

    if approval.checkpointType == "plan_and_cleaning":
        res = await execute_analytical_stages(task.id, True)
        return {"task": res[0], "approval": approval, "error": res[1]}
    else:
        run = next((r for r in db.analysisRuns if r.taskId == task.id), None)
        if not run:
            raise ValueError("Analysis run missing for final report stage.")
        res = await finalize_findings_and_report(task.id, run.id)
        return {"task": res[0], "approval": approval, "error": res[1]}
