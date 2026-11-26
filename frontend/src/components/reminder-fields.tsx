import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { Frequency } from "@/lib/api";
import { frequencyLabel, toLocalInput } from "@/lib/schedule";

export type ReminderDraft = { time: string; frequency: Frequency; message: string };

export function defaultReminderDraft(): ReminderDraft {
  const d = new Date();
  d.setHours(d.getHours() + 1, 0, 0, 0);
  return { time: toLocalInput(d), frequency: "DAILY", message: "" };
}

export function ReminderFields({ value, onChange, idPrefix }: { value: ReminderDraft; onChange: (v: ReminderDraft) => void; idPrefix: string }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-time`}>First dose</Label>
          <Input id={`${idPrefix}-time`} type="datetime-local" required value={value.time} onChange={(e) => onChange({ ...value, time: e.target.value })} className="h-11" />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-freq`}>How often</Label>
          <Select value={value.frequency} onValueChange={(v) => onChange({ ...value, frequency: v as Frequency })}>
            <SelectTrigger id={`${idPrefix}-freq`} className="h-11">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(frequencyLabel) as Frequency[]).map((f) => (
                <SelectItem key={f} value={f}>
                  {frequencyLabel[f]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-msg`}>
          Note <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Textarea id={`${idPrefix}-msg`} placeholder="e.g. Take with food" value={value.message} onChange={(e) => onChange({ ...value, message: e.target.value })} rows={2} />
      </div>
    </div>
  );
}
