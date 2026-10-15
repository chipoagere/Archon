import { eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { equipment } from "@/src/lib/db/schema";
import { getCheckBoard, toDayString } from "@/src/lib/db/queries/instrument-checks";

/**
 * Snapshot of an instrument's status at the moment it is attributed to a
 * measurement result — ALCOA+ "Attributable" (instrument half). Taken once
 * and never recomputed: the question a later reader asks is "was this
 * instrument in calibration and checked on the day this result was
 * produced", not "is it in calibration now".
 */
export interface InstrumentSnapshot {
  instrumentId: string;
  instrumentName: string;
  instrumentSerialNumber: string | null;
  calibrationOverdue: boolean;
  checkOverdue: boolean;
}

/**
 * Builds the snapshot for one instrument, right now, in this organization.
 * Returns `null` if the instrument does not exist or belongs to another
 * organization — the caller must refuse the attribution rather than guess.
 */
export async function snapshotInstrument(
  organizationId: string,
  instrumentId: string,
): Promise<InstrumentSnapshot | null> {
  const [row] = await db
    .select({
      id: equipment.id,
      name: equipment.name,
      serialNumber: equipment.serialNumber,
      organizationId: equipment.organizationId,
      requiresCalibration: equipment.requiresCalibration,
      nextCalibrationDate: equipment.nextCalibrationDate,
    })
    .from(equipment)
    .where(eq(equipment.id, instrumentId))
    .limit(1);

  if (!row || row.organizationId !== organizationId) return null;

  const calibrationOverdue =
    row.requiresCalibration && (row.nextCalibrationDate === null || row.nextCalibrationDate < new Date());

  // Reuses the same board the daily-checks page itself reads, so "overdue"
  // here can never disagree with what that page shows for this instrument.
  const board = await getCheckBoard(organizationId, toDayString(new Date()));
  const checkOverdue = board.some(
    (row) => row.equipmentId === instrumentId && (row.state === "OUTSTANDING" || row.state === "FAILED"),
  );

  return {
    instrumentId: row.id,
    instrumentName: row.name,
    instrumentSerialNumber: row.serialNumber,
    calibrationOverdue,
    checkOverdue,
  };
}
