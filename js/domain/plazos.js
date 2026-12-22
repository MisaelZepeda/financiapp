// Migración única: las tarjetas guardadas antes de `mesesPago` reciben el plazo
// que ya se les aplicaba, así nada cambia de fecha. Excepción: PlataCard, que
// corta el 7 y da hasta el 7 del mes siguiente.

import { mesesPagoDe } from './tarjetas.js';
import { institucionDe } from './instituciones.js';

const PLATA = { diaCorte: 7, diaPago: 7, mesesPago: 1 };

const esPlata = (c) => (institucionDe(c) || institucionDe({ banco: c.nombre }))?.id === 'plata';

// cuentas: { id: cuenta } → rutas a actualizar ({} si no hay nada que migrar).
export function plazosPorMigrar(cuentas) {
    const updates = {};
    Object.entries(cuentas || {}).forEach(([id, c]) => {
        if (c?.tipo !== 'credito' || (c.mesesPago !== undefined && c.mesesPago !== null)) return;
        const campos = esPlata(c) ? PLATA : c.diaPago ? { mesesPago: mesesPagoDe(c) } : {};
        Object.entries(campos).forEach(([k, v]) => { updates[`cuentas/${id}/${k}`] = v; });
    });
    return updates;
}
