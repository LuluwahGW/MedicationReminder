import { queryOptions } from "@tanstack/react-query";

import * as api from "@/lib/api";

export const meQuery = queryOptions({ queryKey: ["me"], queryFn: api.getMe });
export const medsQuery = queryOptions({ queryKey: ["meds", "active"], queryFn: api.listMedications });
export const archivedMedsQuery = queryOptions({ queryKey: ["meds", "archived"], queryFn: api.listArchivedMedications });
export const remindersQuery = queryOptions({ queryKey: ["reminders"], queryFn: api.listReminders, refetchInterval: 60_000 });
export const caregiversQuery = queryOptions({ queryKey: ["caregivers"], queryFn: api.listMyCaregivers });
export const patientsQuery = queryOptions({ queryKey: ["patients"], queryFn: api.listMyPatients });
export const patientMedsQuery = (patientId: number) =>
  queryOptions({ queryKey: ["patients", patientId, "meds"], queryFn: () => api.listPatientMedications(patientId) });
export const motivationQuery = queryOptions({ queryKey: ["motivation"], queryFn: api.getMotivation, staleTime: Infinity, retry: false });
