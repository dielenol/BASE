import postgres from "postgres";

type Connection = ReturnType<typeof postgres>;
export type SubmissionInput = {
  userId: string;
  assignmentId: string;
  requestKey: string;
  answer: string;
};

export async function submit(
  connection: Connection,
  schema: string,
  input: SubmissionInput,
  failAfterInsert = false,
) {
  if (!/^w10_[a-f0-9]+$/.test(schema))
    throw new Error("검증기가 만든 연습 schema만 허용합니다.");
  return connection.begin(async (tx) => {
    const inserted =
      await tx`insert into ${tx(`${schema}.submissions`)} (user_id,assignment_id,request_key,answer)
      values (${input.userId},${input.assignmentId},${input.requestKey},${input.answer})
      on conflict (user_id,assignment_id,request_key) do nothing returning id`;
    if (inserted.length === 0) {
      const [existing] =
        await tx`select id,answer from ${tx(`${schema}.submissions`)}
        where user_id=${input.userId} and assignment_id=${input.assignmentId} and request_key=${input.requestKey}`;
      if (!existing || existing.answer !== input.answer)
        throw new Error("같은 요청 키에 다른 답안을 보낼 수 없습니다.");
      return { id: String(existing.id), reused: true };
    }
    if (failAfterInsert) throw new Error("연습용 중간 오류");
    const changed =
      await tx`update ${tx(`${schema}.assignments`)} set status='submitted'
      where id=${input.assignmentId} and user_id=${input.userId} and status='assigned' returning id`;
    if (changed.length !== 1)
      throw new Error("소유자의 assigned 과제만 제출할 수 있습니다.");
    return { id: String(inserted[0].id), reused: false };
  });
}
