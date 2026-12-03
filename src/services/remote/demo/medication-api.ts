import { medicationApi as liveMedicationApi } from "../../api/api-client"
import { isDemoData } from "../../api/config"
import { demoMedicationApi } from "./medication"

/** The medication endpoints, or their local demo stand-in (NEXT_PUBLIC_MEDICATION_DATA=demo). */
const api = () => (isDemoData("medication") ? demoMedicationApi : liveMedicationApi)

export const medicationApi: typeof liveMedicationApi = {
  animals: (date) => api().animals(date),
  day: (stayId, date) => api().day(stayId, date),
  recordAdministration: (body) => api().recordAdministration(body),
}
