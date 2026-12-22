// Cargos que se repiten cada mes: los que aún no son pago fijo y los que subieron de precio.
// Solo mira movimientos ya registrados; no cambia nada por su cuenta.

import { hoyISO, diasEntre } from './fechas.js';
import { siguienteFecha } from './recurrentes.js';
import { normalizar, sugerirCategoria } from './autocategoria.js';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const r2 = (n) => Math.round(n * 100) / 100;

// "Netflix 0425" y "NETFLIX diciembre" son el mismo cargo. Sirve también como clave en Firebase.
export function claveCargo(desc) {
    return normalizar(desc).split(/[^a-z0-9]+/).filter(p => p && !/^\d+$/.test(p) && !MESES.includes(p)).join('-').slice(0, 60);
}

const esCargo = (t) => t.tipo === 'gasto' && !t.paraTercero && !(Number(t.msi) > 1) && t.desc && t.fecha && Number(t.monto) > 0;
const porFecha = (a, b) => a.fecha.localeCompare(b.fecha) || (a.creadoEn || 0) - (b.creadoEn || 0);
const esMensual = (a, b) => { const d = diasEntre(a.fecha, b.fecha); return d >= 25 && d <= 36; };
const parecidos = (a, b, margen) => Math.max(a.monto, b.monto) / Math.min(a.monto, b.monto) <= margen;
// Recibos que pueden variar un poco cada mes. En lo demás (comida, transporte…) el monto
// debe ser casi igual: ir al cine una vez al mes no es un pago fijo.
const DE_RECIBO = ['suscripciones', 'servicios', 'vivienda'];

function agrupar(txs) {
    const grupos = {};
    txs.forEach(t => { const k = claveCargo(t.desc); if (k) (grupos[k] ||= []).push(t); });
    return grupos;
}

function diaHabitual(cargos) {
    const veces = {};
    cargos.forEach(t => { const d = Number(t.fecha.slice(8)); veces[d] = (veces[d] || 0) + 1; });
    return Number(Object.entries(veces).sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0]);
}

// Cargos mensuales que todavía no están en Pagos fijos. Pide 3 seguidos con montos parecidos (casi iguales si no es un recibo),
// o 2 si es una suscripción conocida (Netflix, Spotify…) o de esa categoría.
export function detectarSuscripciones(transacciones, recurrentes = [], ignoradas = {}, hoy = new Date()) {
    const h = hoyISO(hoy);
    const yaFijos = new Set(recurrentes.map(r => claveCargo(r.desc)));
    return Object.entries(agrupar(transacciones.filter(t => esCargo(t) && !t.recurrenteId && t.fecha <= h))).flatMap(([clave, lista]) => {
        if (yaFijos.has(clave) || ignoradas?.[clave]) return [];
        const cargos = lista.sort(porFecha).slice(-6);
        const ultimo = cargos.at(-1);
        if (diasEntre(ultimo.fecha, h) > 38) return [];   // ya no se cobra
        const sugerida = sugerirCategoria(ultimo.desc)?.categoriaId;
        const margen = [ultimo.categoriaId, sugerida].some(c => DE_RECIBO.includes(c)) ? 1.35 : 1.05;
        // Racha mensual que termina en el último cargo.
        let n = 1;
        while (n < cargos.length && esMensual(cargos.at(-n - 1), cargos.at(-n)) && parecidos(cargos.at(-n - 1), cargos.at(-n), margen)) n++;
        // Otro cargo pegado a la racha: se compra seguido, no es un cobro mensual.
        if (n < cargos.length && diasEntre(cargos.at(-n - 1).fecha, cargos.at(-n).fecha) < 25) return [];
        const conocida = ultimo.categoriaId === 'suscripciones' || sugerida === 'suscripciones';
        if (n < (conocida ? 2 : 3)) return [];
        const diaMes = diaHabitual(cargos.slice(-n));
        let proximaFecha = ultimo.fecha;
        do proximaFecha = siguienteFecha({ frecuencia: 'mensual', diaMes }, proximaFecha); while (proximaFecha < h);
        return [{ clave, desc: ultimo.desc, monto: Number(ultimo.monto), cuentaId: ultimo.cuentaId, categoriaId: ultimo.categoriaId || 'otros', diaMes, veces: n, ultima: ultimo.fecha, proximaFecha }];
    }).sort((a, b) => b.monto - a.monto);
}

// Cobros mensuales cuyo precio era estable y el último llegó más caro.
// → [{ clave, desc, antes, ahora, fecha, recurrenteId|null }]
// Los que varían cada mes (luz, agua) no cuentan: antes de subir, los dos previos
// deben ser iguales, o el previo igual al monto de tu pago fijo.
export function subidasDePrecio(transacciones, recurrentes = [], hoy = new Date()) {
    const h = hoyISO(hoy);
    const cargos = transacciones.filter(t => esCargo(t) && t.fecha <= h);
    const activos = recurrentes.filter(r => r.activo !== false && r.tipo === 'gasto' && r.frecuencia === 'mensual');
    const deFijo = (t) => activos.find(r => r.id === t.recurrenteId) || (!t.recurrenteId && activos.find(r => claveCargo(r.desc) === claveCargo(t.desc)));
    const grupos = {};
    cargos.forEach(t => {
        const r = deFijo(t), k = r ? `r:${r.id}` : claveCargo(t.desc);
        if (k) (grupos[k] ||= { fijo: r || null, lista: [] }).lista.push(t);
    });
    return Object.values(grupos).flatMap(({ fijo, lista }) => {
        const [previo2, previo, ultimo] = [null, null, null, ...lista.sort(porFecha)].slice(-3);
        if (!previo || diasEntre(ultimo.fecha, h) > 38 || !esMensual(previo, ultimo)) return [];
        const antes = Number(previo.monto), ahora = Number(ultimo.monto);
        const estable = (fijo && r2(fijo.monto) === r2(antes)) || (previo2 && esMensual(previo2, previo) && r2(previo2.monto) === r2(antes));
        if (!estable || ahora - antes < 1) return [];
        if (fijo && Number(fijo.monto) >= ahora) return [];   // ya lo actualizaste
        return [{ clave: claveCargo(fijo?.desc || ultimo.desc), desc: fijo?.desc || ultimo.desc, antes, ahora, fecha: ultimo.fecha, recurrenteId: fijo?.id || null }];
    }).sort((a, b) => (b.ahora - b.antes) - (a.ahora - a.antes));
}
