// Apartados: dinero que quieres guardar aunque siga en la misma cuenta. Se guarda
// en la cuenta (`apartado`) y no mueve nada: el saldo sigue siendo el del banco y
// no es un gasto. Puede contar como avance de una meta (`apartadoMetaId`).

const r2 = (n) => Math.round(n * 100) / 100;

// → null si la cuenta no tiene apartado; si no { monto, libre, usado, cubierto }
//   libre: lo que queda sin apartar · usado: lo que ya tomaste de lo apartado
//   cubierto: la parte de lo apartado que de verdad está en la cuenta
export function estadoApartado(cuenta, saldo) {
    const monto = Number(cuenta?.apartado) || 0;
    if (!(monto > 0) || cuenta.tipo === 'credito') return null;
    const s = Number(saldo) || 0;
    const cubierto = Math.min(monto, Math.max(0, s));
    return { monto: r2(monto), libre: r2(Math.max(0, s - monto)), usado: r2(monto - cubierto), cubierto: r2(cubierto) };
}

// Total apartado que sí está en las cuentas.
export function totalApartado(cuentas, saldos) {
    return r2(cuentas.reduce((a, c) => a + (estadoApartado(c, saldos[c.id])?.cubierto || 0), 0));
}

// Avance real de cada meta: lo abonado a mano (`abonado`) más el saldo de la cuenta
// ligada (`deCuenta`) más lo apartado para ella (`deApartado`). Si el apartado es el
// mismo dinero que ya habías abonado (`apartadoYaAbonado`), no se cuenta dos veces.
export function metasConCuentas(metas, cuentas, saldos) {
    const porId = Object.fromEntries(cuentas.map(c => [c.id, c]));
    return metas.map(m => {
        const abonado = Number(m.montoActual) || 0;
        const deCuenta = porId[m.cuentaId] ? Number(saldos[m.cuentaId]) || 0 : 0;
        let mismo = 0, aparte = 0;
        cuentas.forEach(c => {
            if (c.apartadoMetaId !== m.id || c.id === m.cuentaId) return;
            const monto = estadoApartado(c, saldos[c.id])?.cubierto || 0;
            if (c.apartadoYaAbonado) mismo += monto; else aparte += monto;
        });
        return { ...m, abonado, deCuenta, deApartado: r2(mismo + aparte), montoActual: r2(Math.max(abonado, mismo) + aparte + deCuenta) };
    });
}
