import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type {
  WeeklyReviewDraftValues,
  WeeklyReviewFocusItems,
} from "@/modules/reviews/types";

export type WeeklyReviewReflectionValues = Pick<
  WeeklyReviewDraftValues,
  "wentWell" | "blockers"
>;

export function WeeklyReviewReflectionTextFields({
  values,
  onChange,
  onBlur,
  idPrefix,
  disabled = false,
}: {
  values: WeeklyReviewReflectionValues;
  onChange: (values: WeeklyReviewReflectionValues) => void;
  onBlur?: () => void;
  idPrefix: string;
  disabled?: boolean;
}) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ReviewTextarea
        id={`${idPrefix}-went-well`}
        label="잘된 점"
        description="선택 · 이번 주에 유지하고 싶은 흐름을 적어보세요."
        value={values.wentWell}
        onChange={(wentWell) => onChange({ ...values, wentWell })}
        onBlur={onBlur}
        disabled={disabled}
      />
      <ReviewTextarea
        id={`${idPrefix}-blockers`}
        label="막힌 점"
        description="선택 · 다음 주에 제거하거나 다르게 다룰 마찰을 적어보세요."
        value={values.blockers}
        onChange={(blockers) => onChange({ ...values, blockers })}
        onBlur={onBlur}
        disabled={disabled}
      />
    </div>
  );
}

export function WeeklyReviewReflectionFields({
  values,
  onChange,
  onBlur,
  idPrefix,
  disabled = false,
}: {
  values: WeeklyReviewDraftValues;
  onChange: (values: WeeklyReviewDraftValues) => void;
  onBlur?: () => void;
  idPrefix: string;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-5" data-review-reflection-fields>
      <WeeklyReviewReflectionTextFields
        values={values}
        onChange={(reflection) => onChange({ ...values, ...reflection })}
        onBlur={onBlur}
        idPrefix={idPrefix}
        disabled={disabled}
      />
      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">다음 주 집중 과제</legend>
        <p className="text-xs text-muted-foreground">
          완료하려면 240자 이하 자유 문장 3개를 모두 입력해야 합니다.
        </p>
        <div className="grid gap-3 lg:grid-cols-3">
          {values.focusItems.map((item, index) => {
            const id = `${idPrefix}-focus-${index + 1}`;
            return (
              <div key={id} className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor={id}>집중 과제 {index + 1}</Label>
                  <span className="text-xs tabular-nums text-muted-foreground">{item.length}/240</span>
                </div>
                <Input
                  id={id}
                  value={item}
                  maxLength={240}
                  required
                  disabled={disabled}
                  onBlur={onBlur}
                  onChange={(event) => {
                    const focusItems = [...values.focusItems] as WeeklyReviewFocusItems;
                    focusItems[index] = event.target.value;
                    onChange({ ...values, focusItems });
                  }}
                />
              </div>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}

function ReviewTextarea({
  id,
  label,
  description,
  value,
  onChange,
  onBlur,
  disabled,
}: {
  id: string;
  label: string;
  description: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  disabled: boolean;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-end justify-between gap-3">
        <div>
          <Label htmlFor={id}>{label}</Label>
          <p className="mt-1 text-xs text-muted-foreground">{description}</p>
        </div>
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
          {value.length}/4,000
        </span>
      </div>
      <Textarea
        id={id}
        value={value}
        maxLength={4_000}
        rows={6}
        disabled={disabled}
        onBlur={onBlur}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}
