// ============================================================
// positionHandle.js — Maniglia di posizione: permette di modificare
// la posizione di partenza della particella trascinandola nella scena.
//
// È una terna Est-Nord-Su (EnuFrame) con origine nel centro della
// sfera a t = 0 e assi paralleli a quelli della terna locale relativa:
// figlia della Terra (vedi Simulation), è posizionata da
// Particle.reset() insieme alle terne locali.
//
// Opera in una modalità alla volta, una per componente della posizione
// di partenza:
//   "latitude"  trascinamento lungo l'asse Y (Nord);
//   "longitude" trascinamento lungo l'asse X (Est);
//   "altitude"  trascinamento lungo l'asse Z (Su).
// Senza modalità (null) la maniglia non è in uso.
// ============================================================

import { EnuFrame } from "./enuFrame.js";

// Modalità, nell'ordine degli assi X, Y, Z della terna.
export const POSITION_HANDLE_MODES = ["longitude", "latitude", "altitude"];

export class PositionHandle extends EnuFrame {
    // Modalità attiva (una di POSITION_HANDLE_MODES) o null.
    mode = null;

    // Imposta la modalità "mode" (una di POSITION_HANDLE_MODES o null);
    // un valore non valido è ignorato.
    setMode(mode) {
        if (mode === null || POSITION_HANDLE_MODES.includes(mode)) {
            this.mode = mode;
        }
    }
}
