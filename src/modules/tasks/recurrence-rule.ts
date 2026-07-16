import * as rruleModule from "rrule";

const rrulestr =
  rruleModule.rrulestr ??
  (
    rruleModule as typeof rruleModule & {
      default?: typeof rruleModule;
    }
  ).default!.rrulestr;

export function expandSeriesOccurrences(input: {
  rrule: string;
  startsAt: Date;
  after: Date;
  through: Date;
}) {
  const rule = rrulestr(input.rrule, { dtstart: input.startsAt });
  return rule.between(input.after, input.through, true);
}

export function getNextSeriesOccurrence(input: {
  rrule: string;
  startsAt: Date;
  after: Date;
  inclusive?: boolean;
}) {
  const rule = rrulestr(input.rrule, { dtstart: input.startsAt });
  return rule.after(input.after, input.inclusive ?? false);
}
