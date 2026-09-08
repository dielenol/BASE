import { randomUUID } from "node:crypto";
import type { Client } from "pg";

/** One record per learning dataset, including JSON scalars and timestamp microseconds. */
export async function seedLearningFixture(client: Client, owner: string) {
  await client.query(
    "INSERT INTO learning_profiles (id,display_name,onboarding_completed_at) VALUES ($1,'Imported learner','2026-08-01T00:00:00.123456Z')",
    [owner],
  );
  await client.query(
    "INSERT INTO learning_diagnostic_attempts (user_id,scores,recommended_module_id) VALUES ($1,$2,'module-test')",
    [owner, '{"react":42}'],
  );
  await client.query(
    "INSERT INTO learning_lesson_progress (user_id,lesson_id,status,completed_at) VALUES ($1,'lesson-test','completed','2026-08-01T00:00:00.123456Z')",
    [owner],
  );
  await client.query(
    "INSERT INTO learning_lesson_check_attempts (user_id,lesson_id,answers,score,passed) VALUES ($1,'lesson-test',$2,100,true)",
    [owner, '{"q":"private learner answer"}'],
  );
  const assignments = await client.query<{ id: string }>(
    "INSERT INTO learning_assignment_instances (user_id,lesson_id,source,difficulty,spec) VALUES ($1,'lesson-test','template','standard',$2) RETURNING id",
    [
      owner,
      '{"title":"fixture","objectives":["A"],"brief":"B","constraints":[],"acceptanceCriteria":["C"],"testPlan":[],"reflectionQuestions":[],"estimatedMinutes":40}',
    ],
  );
  await client.query(
    "INSERT INTO learning_submissions (user_id,assignment_instance_id,implementation_summary,test_evidence,reflection,criteria_checks,ai_feedback) VALUES ($1,$2,'summary','evidence','reflection',$3,$4)",
    [
      owner,
      assignments.rows[0].id,
      '["C"]',
      '{"summary":"feedback","criteria":[],"strengths":[],"gaps":[],"nextActions":[],"recommendation":"revise"}',
    ],
  );
  await client.query(
    "INSERT INTO learning_study_sessions (user_id,activity_type,duration_minutes,note,studied_on) VALUES ($1,'lesson',42,'한글 메모','2026-08-01')",
    [owner],
  );
  await client.query(
    "INSERT INTO learning_coding_test_attempts (user_id,unit_id,problem_id,idempotency_key,result,language,duration_minutes,approach,time_complexity,space_complexity,test_evidence,reflection,review_due_at) VALUES ($1,'unit','problem',$2,'solved','TypeScript',42,'approach','O(n)','O(1)','evidence','reflection','2026-08-03T00:00:00Z')",
    [owner, randomUUID()],
  );
  await client.query(
    "INSERT INTO learning_weekly_reviews (user_id,week_start,wins,blockers,next_plan,energy_score) VALUES ($1,'2026-08-03','wins','blockers','next',3)",
    [owner],
  );
  await client.query(
    "INSERT INTO learning_ai_runs (user_id,purpose,model_id,prompt_version,status,latency_ms,response_json) VALUES ($1,'hint','model','v1','succeeded',20,$2)",
    [owner, '"JSON scalar response"'],
  );
  await client.query(
    "INSERT INTO learning_career_stories (user_id,prompt_id,situation,alternatives,decision,evidence,outcome,remaining_risk) VALUES ($1,'prompt','situation','alternatives','decision','evidence','outcome','risk')",
    [owner],
  );
  await client.query(
    "INSERT INTO learning_glossary_reviews (user_id,term_id,last_result,review_due_at) VALUES ($1,'term','recalled','2026-08-04T00:00:00Z')",
    [owner],
  );
  await client.query(
    "INSERT INTO learning_competency_evidence (user_id,competency_id,criteria_version,demonstrated_depth,status,evidence_summary,evidence_fingerprint) VALUES ($1,'competency',1,3,'self_verified','This evidence preserves every historical attempt.',$2)",
    [owner, "a".repeat(64)],
  );
  await client.query(
    "INSERT INTO learning_curriculum_condition_activations (user_id,curriculum_id,requirement_id) VALUES ($1,'frontend-career','requirement')",
    [owner],
  );
}
